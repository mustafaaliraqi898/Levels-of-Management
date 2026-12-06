const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const updateConfig = require('./update-config.cjs');

function parseSemver(versionStr) {
  const clean = String(versionStr || '').trim().replace(/^v/i, '');
  const match = clean.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split('.') : [],
    raw: clean,
  };
}

function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) {
    return String(a || '').localeCompare(String(b || ''));
  }
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  // Release version > prerelease version
  if (pa.prerelease.length === 0 && pb.prerelease.length > 0) return 1;
  if (pa.prerelease.length > 0 && pb.prerelease.length === 0) return -1;

  const maxLen = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < maxLen; i++) {
    const x = pa.prerelease[i];
    const y = pb.prerelease[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const xNum = /^\d+$/.test(x) ? Number(x) : null;
    const yNum = /^\d+$/.test(y) ? Number(y) : null;
    if (xNum !== null && yNum !== null) {
      if (xNum !== yNum) return xNum > yNum ? 1 : -1;
    } else if (xNum !== null) {
      return -1;
    } else if (yNum !== null) {
      return 1;
    } else if (x !== y) {
      return x > y ? 1 : -1;
    }
  }
  return 0;
}

function isPrereleaseVersion(versionStr) {
  const parsed = parseSemver(versionStr);
  return Boolean(parsed && parsed.prerelease.length > 0);
}

function normalizeSha512ToBuffer(expectedHash) {
  if (!expectedHash || typeof expectedHash !== 'string') return null;
  const trimmed = expectedHash.trim();
  if (/^[a-fA-F0-9]{128}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  // electron-builder latest.yml uses base64 sha512 (88 chars ending with ==)
  try {
    const buf = Buffer.from(trimmed, 'base64');
    if (buf.length === 64) return buf;
  } catch {}
  return null;
}

function verifyFileSha512(filePath, expectedHash) {
  if (!filePath || !fs.existsSync(filePath)) {
    return { valid: false, reason: 'ملف التحديث المحمّل غير موجود على القرص.' };
  }
  const expectedBuf = normalizeSha512ToBuffer(expectedHash);
  if (!expectedBuf) {
    return { valid: false, reason: 'بصمة التحقق SHA-512 غير متوفرة أو صيغتها غير صالحة.' };
  }
  try {
    const fileData = fs.readFileSync(filePath);
    if (!fileData || fileData.length === 0) {
      return { valid: false, reason: 'ملف التحديث المحمّل فارغ أو تالف.' };
    }
    const actualBuf = crypto.createHash('sha512').update(fileData).digest();
    const actualBase64 = actualBuf.toString('base64');
    const actualHex = actualBuf.toString('hex');
    if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
      return {
        valid: false,
        actualBase64,
        actualHex,
        reason: 'فشل تطابق التوقيع التشفيري SHA-512 لملف التحديث. تم حذف الملف غير الموثوق لحماية النظام.',
      };
    }
    return { valid: true, actualBase64, actualHex };
  } catch (err) {
    return { valid: false, reason: `تعذر قراءة أو فحص سلامة ملف التحديث: ${err.message}` };
  }
}

function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {}
}

function createUpdaterService(options = {}) {
  const cfg = options.config || updateConfig.getUpdateConfig();
  const db = options.db;
  const app = options.app || null;
  const userDataPath = options.userDataPath || (db && typeof db._resolveUserDataPath === 'function' ? db._resolveUserDataPath() : process.cwd());
  const stateFilePath = path.join(userDataPath, 'update-state.json');
  const pendingVerificationPath = path.join(userDataPath, 'pending-update-verification.json');
  const onStatusChanged = typeof options.onStatusChanged === 'function' ? options.onStatusChanged : () => {};
  const stopBackgroundServicesBeforeInstall =
    typeof options.stopBackgroundServicesBeforeInstall === 'function'
      ? options.stopBackgroundServicesBeforeInstall
      : async () => {};
  const getHasUnsavedEdits =
    typeof options.getHasUnsavedEdits === 'function' ? options.getHasUnsavedEdits : () => false;

  let currentVersion = options.currentVersion;
  if (!currentVersion) {
    if (app && typeof app.getVersion === 'function') {
      try {
        currentVersion = app.getVersion();
      } catch {}
    }
    if (!currentVersion) {
      try {
        const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
        currentVersion = pkg.version || '1.0.0';
      } catch {
        currentVersion = '1.0.0';
      }
    }
  }

  let autoUpdater = options.autoUpdater || null;
  let CancellationTokenClass = options.CancellationToken || null;
  if (!autoUpdater && process.env.NODE_ENV !== 'test') {
    try {
      const eu = require('electron-updater');
      autoUpdater = eu.autoUpdater;
      CancellationTokenClass = eu.CancellationToken;
    } catch (err) {
      console.warn('electron-updater could not be loaded:', err.message);
    }
  }

  function loadPersistedState() {
    const defaults = {
      channel: cfg.defaultChannel === 'beta' ? 'beta' : 'stable',
      betaFeedUrl: '',
      lastSuccessfulCheckAt: null,
      knownPolicy: null,
      recoveryStatus: null,
    };
    try {
      if (fs.existsSync(stateFilePath)) {
        const parsed = JSON.parse(fs.readFileSync(stateFilePath, 'utf8'));
        return {
          ...defaults,
          ...parsed,
          channel: parsed.channel === 'beta' ? 'beta' : 'stable',
        };
      }
    } catch {}
    return defaults;
  }

  function savePersistedState(nextPersisted) {
    try {
      fs.mkdirSync(userDataPath, { recursive: true, mode: 0o700 });
      const tmp = `${stateFilePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(nextPersisted, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, stateFilePath);
    } catch (err) {
      console.warn('Failed to persist update-state.json:', err.message);
    }
  }

  let persisted = loadPersistedState();
  let activeCancellationToken = null;
  let hasUnsavedEditsFlag = false;
  let downloadedFilePath = null;
  let verifiedInstallerSha512 = null;
  let expectedSha512FromFeed = null;

  let runtimeState = {
    currentVersion,
    channel: persisted.channel,
    betaFeedUrl: persisted.betaFeedUrl || '',
    repositoryUrl: cfg.updatesRepoUrl,
    status: 'up_to_date',
    statusLabelAr: updateConfig.getStatusLabelArabic('up_to_date'),
    updateAvailable: false,
    latestVersion: null,
    releaseDate: null,
    releaseSizeBytes: null,
    releaseNotes: '',
    policy: 'normal',
    policyLabelAr: updateConfig.UPDATE_POLICY_LABELS_AR.normal,
    mandatory: false,
    graceDays: 0,
    graceDeadline: null,
    graceExpired: false,
    remainingGraceDays: null,
    remainingGraceHours: null,
    downloadProgress: 0,
    bytesTransferred: 0,
    bytesTotal: 0,
    bytesPerSecond: 0,
    lastCheckedAt: persisted.lastSuccessfulCheckAt,
    sessionDismissed: false,
    errorMessage: null,
    isOfflineFallback: false,
    recoveryStatus: persisted.recoveryStatus || null,
    autoDownload: false,
    autoInstallOnAppQuit: false,
    sha512Verified: false,
  };

  // Restore any persisted active mandatory policy on offline startup
  if (persisted.knownPolicy && persisted.knownPolicy.version) {
    if (compareSemver(persisted.knownPolicy.version, currentVersion) > 0) {
      const grace = updateConfig.computeGraceStatus(persisted.knownPolicy);
      runtimeState = {
        ...runtimeState,
        updateAvailable: true,
        status: 'awaiting_confirmation',
        statusLabelAr: updateConfig.getStatusLabelArabic('awaiting_confirmation'),
        latestVersion: persisted.knownPolicy.version,
        releaseDate: persisted.knownPolicy.releaseDate,
        releaseSizeBytes: persisted.knownPolicy.releaseSizeBytes || null,
        releaseNotes: persisted.knownPolicy.cleanNotes || '',
        policy: persisted.knownPolicy.policy || 'normal',
        policyLabelAr: persisted.knownPolicy.policyLabelAr || updateConfig.UPDATE_POLICY_LABELS_AR.normal,
        mandatory: Boolean(persisted.knownPolicy.mandatory),
        graceDays: Number(persisted.knownPolicy.graceDays || 0),
        graceDeadline: persisted.knownPolicy.graceDeadline || null,
        graceExpired: grace.graceExpired,
        remainingGraceDays: grace.remainingDays,
        remainingGraceHours: grace.remainingHours,
        isOfflineFallback: true,
      };
    } else {
      persisted.knownPolicy = null;
      savePersistedState(persisted);
    }
  }

  function refreshGraceTimings() {
    if (runtimeState.policy === 'normal' || !runtimeState.updateAvailable) {
      runtimeState.graceExpired = false;
      runtimeState.remainingGraceDays = null;
      runtimeState.remainingGraceHours = null;
      return;
    }
    const grace = updateConfig.computeGraceStatus({
      policy: runtimeState.policy,
      graceDeadline: runtimeState.graceDeadline,
      graceDays: runtimeState.graceDays,
    });
    runtimeState.graceExpired = grace.graceExpired;
    runtimeState.remainingGraceDays = grace.remainingDays;
    runtimeState.remainingGraceHours = grace.remainingHours;
  }

  function setStatus(statusCode, patch = {}) {
    runtimeState = {
      ...runtimeState,
      ...patch,
      status: statusCode,
      statusLabelAr: updateConfig.getStatusLabelArabic(statusCode),
    };
    refreshGraceTimings();
    onStatusChanged(getState());
  }

  function getState() {
    refreshGraceTimings();
    return { ...runtimeState };
  }

  function configureAutoUpdaterFeed(targetChannel = runtimeState.channel, betaUrlOverride = runtimeState.betaFeedUrl) {
    if (!autoUpdater) return { ok: false, reason: 'محرك التحديث متاح في بيئة التطبيق المكتبي فقط.' };

    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.allowDowngrade = false;
    autoUpdater.allowPrerelease = targetChannel === 'beta';

    if (targetChannel === 'beta') {
      const candidateUrl = String(betaUrlOverride || process.env.SCHOOL_GRADES_BETA_FEED_URL || '').trim();
      updateConfig.assertBetaNeverTargetsPublicRepo('beta', { url: candidateUrl });
      if (!candidateUrl) {
        return {
          ok: false,
          reason:
            'قناة التجربة (Beta) معزولة ولا تستخدم مستودع التحديثات العام. يرجى تحديد رابط خادم اختبار خاص أو استخدام المثبت التجريبي على جهاز الاختبار.',
        };
      }
      const urlCheck = updateConfig.validateFeedUrl(candidateUrl, { allowLocalTestHttp: process.env.NODE_ENV === 'test' });
      if (!urlCheck.valid) {
        return { ok: false, reason: urlCheck.reason };
      }
      autoUpdater.setFeedURL({
        provider: 'generic',
        url: urlCheck.url,
        channel: 'beta',
      });
      return { ok: true, feedUrl: urlCheck.url };
    }

    const publicFeedValidation = updateConfig.validateFeedUrl(cfg.updatesRepoUrl);
    if (!publicFeedValidation.valid) {
      return { ok: false, reason: publicFeedValidation.reason };
    }
    autoUpdater.setFeedURL({
      provider: 'github',
      owner: cfg.owner,
      repo: cfg.updatesRepo,
      releaseType: 'release',
    });
    return { ok: true, feedUrl: cfg.updatesRepoUrl };
  }

  function bindAutoUpdaterEvents() {
    if (!autoUpdater || autoUpdater.__schoolGradesBound) return;
    autoUpdater.__schoolGradesBound = true;
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.allowDowngrade = false;

    autoUpdater.on('checking-for-update', () => {
      setStatus('checking', { errorMessage: null });
    });

    autoUpdater.on('update-available', (info) => {
      const incomingVersion = String(info?.version || '').trim();
      if (!incomingVersion || compareSemver(incomingVersion, currentVersion) <= 0) {
        const nowIso = new Date().toISOString();
        persisted.lastSuccessfulCheckAt = nowIso;
        savePersistedState(persisted);
        setStatus('up_to_date', {
          updateAvailable: false,
          lastCheckedAt: nowIso,
          errorMessage: null,
          isOfflineFallback: false,
        });
        return;
      }

      if (runtimeState.channel === 'stable' && isPrereleaseVersion(incomingVersion)) {
        // Stable builds must never accept prerelease/beta tags
        const nowIso = new Date().toISOString();
        persisted.lastSuccessfulCheckAt = nowIso;
        savePersistedState(persisted);
        setStatus('up_to_date', {
          updateAvailable: false,
          lastCheckedAt: nowIso,
          errorMessage: null,
        });
        return;
      }

      const policyMeta = updateConfig.parseUpdatePolicyMetadata(info?.releaseNotes, info?.releaseDate, cfg);
      const firstFile = Array.isArray(info?.files) && info.files.length > 0 ? info.files[0] : null;
      const releaseSizeBytes = Number(firstFile?.size || info?.size || 0) || null;
      expectedSha512FromFeed = String(firstFile?.sha512 || info?.sha512 || '').trim() || null;

      const nowIso = new Date().toISOString();
      persisted.lastSuccessfulCheckAt = nowIso;
      persisted.knownPolicy = {
        version: incomingVersion,
        policy: policyMeta.policy,
        policyLabelAr: policyMeta.policyLabelAr,
        mandatory: policyMeta.mandatory,
        graceDays: policyMeta.graceDays,
        releaseDate: policyMeta.releaseDate,
        graceDeadline: policyMeta.graceDeadline,
        summary: policyMeta.summary,
        cleanNotes: policyMeta.cleanNotes,
        releaseSizeBytes,
        sha512: expectedSha512FromFeed,
      };
      savePersistedState(persisted);

      setStatus('update_available', {
        updateAvailable: true,
        latestVersion: incomingVersion,
        releaseDate: policyMeta.releaseDate,
        releaseSizeBytes,
        releaseNotes: policyMeta.cleanNotes || policyMeta.summary || 'يتوفر إصدار جديد يتضمن تحسينات واستقراراً أعلى للنظام.',
        policy: policyMeta.policy,
        policyLabelAr: policyMeta.policyLabelAr,
        mandatory: policyMeta.mandatory,
        graceDays: policyMeta.graceDays,
        graceDeadline: policyMeta.graceDeadline,
        lastCheckedAt: nowIso,
        errorMessage: null,
        isOfflineFallback: false,
        sha512Verified: false,
      });

      // Immediately reflect awaiting user consent since autoDownload is disabled
      setStatus('awaiting_confirmation');
    });

    autoUpdater.on('update-not-available', () => {
      const nowIso = new Date().toISOString();
      persisted.lastSuccessfulCheckAt = nowIso;
      persisted.knownPolicy = null;
      savePersistedState(persisted);
      downloadedFilePath = null;
      verifiedInstallerSha512 = null;
      setStatus('up_to_date', {
        updateAvailable: false,
        latestVersion: currentVersion,
        releaseDate: null,
        releaseSizeBytes: null,
        releaseNotes: '',
        policy: 'normal',
        policyLabelAr: updateConfig.UPDATE_POLICY_LABELS_AR.normal,
        mandatory: false,
        graceDays: 0,
        graceDeadline: null,
        downloadProgress: 0,
        bytesTransferred: 0,
        bytesTotal: 0,
        bytesPerSecond: 0,
        lastCheckedAt: nowIso,
        errorMessage: null,
        isOfflineFallback: false,
        sha512Verified: false,
      });
    });

    autoUpdater.on('download-progress', (progress) => {
      setStatus('downloading', {
        downloadProgress: Math.min(100, Math.max(0, Number(progress?.percent || 0))),
        bytesTransferred: Number(progress?.transferred || 0),
        bytesTotal: Number(progress?.total || runtimeState.releaseSizeBytes || 0),
        bytesPerSecond: Number(progress?.bytesPerSecond || 0),
        errorMessage: null,
      });
    });

    autoUpdater.on('update-downloaded', (info) => {
      activeCancellationToken = null;
      const targetFile = info?.downloadedFile || downloadedFilePath;
      const expectedSha512 = String(
        info?.files?.[0]?.sha512 || info?.sha512 || expectedSha512FromFeed || persisted.knownPolicy?.sha512 || ''
      ).trim();

      setStatus('downloaded', {
        downloadProgress: 100,
        bytesTransferred: runtimeState.bytesTotal || runtimeState.releaseSizeBytes || 0,
        errorMessage: null,
      });

      const shaResult = verifyFileSha512(targetFile, expectedSha512);
      if (!shaResult.valid) {
        safeUnlink(targetFile);
        downloadedFilePath = null;
        verifiedInstallerSha512 = null;
        setStatus('integrity_error', {
          sha512Verified: false,
          downloadProgress: 0,
          errorMessage: shaResult.reason,
        });
        if (db && typeof db.recordUpdateHistory === 'function') {
          void db.recordUpdateHistory({
            id: `upd-sha-${Date.now()}`,
            fromVersion: currentVersion,
            toVersion: runtimeState.latestVersion || info?.version || 'unknown',
            channel: runtimeState.channel,
            policy: runtimeState.policy,
            status: 'integrity_error',
            errorMessage: shaResult.reason,
            startedAt: new Date().toISOString(),
            completedAt: new Date().toISOString(),
          }).catch(() => {});
        }
        return;
      }

      downloadedFilePath = targetFile;
      verifiedInstallerSha512 = shaResult.actualBase64;
      setStatus('ready_to_install', {
        sha512Verified: true,
        downloadProgress: 100,
        errorMessage: null,
      });
    });

    autoUpdater.on('error', (err) => {
      activeCancellationToken = null;
      const msg = String(err?.message || err || '');
      const lower = msg.toLowerCase();

      if (lower.includes('sha512') || lower.includes('checksum') || lower.includes('integrity') || lower.includes('signature')) {
        if (downloadedFilePath) {
          safeUnlink(downloadedFilePath);
          downloadedFilePath = null;
        }
        verifiedInstallerSha512 = null;
        setStatus('integrity_error', {
          sha512Verified: false,
          errorMessage: 'تعذر التحقق من سلامة ملف التحديث أو تطابق بصمة SHA-512. تم إلغاء التحديث لحماية النظام.',
        });
        return;
      }

      if (runtimeState.status === 'downloading') {
        setStatus('download_error', {
          errorMessage: 'انقطع الاتصال أو تعذر إكمال تحميل التحديث. يمكنك المحاولة مجدداً عند استقرار الإنترنت.',
        });
        return;
      }

      setStatus('connection_error', {
        isOfflineFallback: Boolean(persisted.knownPolicy),
        errorMessage: 'تعذر الاتصال بخادم التحديثات. يستمر البرنامج بالعمل محلياً دون اتصال.',
      });
    });
  }

  bindAutoUpdaterEvents();

  async function checkForUpdates(checkOptions = {}) {
    const manual = Boolean(checkOptions.manual);
    if (manual) {
      runtimeState.sessionDismissed = false;
    }

    if (!autoUpdater) {
      setStatus('connection_error', {
        errorMessage: 'خدمة التحديث التلقائي متاحة داخل تطبيق سطح المكتب المثبت فقط.',
      });
      return { success: false, state: getState() };
    }

    if (
      app &&
      app.isPackaged === false &&
      !options.autoUpdater &&
      !process.env.SCHOOL_GRADES_FORCE_DEV_UPDATER &&
      runtimeState.channel === 'stable'
    ) {
      if (!manual) {
        return { success: true, skippedUnpackaged: true, state: getState() };
      }
      return {
        success: true,
        skippedUnpackaged: true,
        error: 'فحص التحديثات عبر GitHub Releases يعمل في النسخة المثبتة (Windows EXE) بعد البناء.',
        state: getState(),
      };
    }

    let feedSetup;
    try {
      feedSetup = configureAutoUpdaterFeed(runtimeState.channel, runtimeState.betaFeedUrl);
    } catch (guardErr) {
      setStatus('connection_error', { errorMessage: guardErr.message });
      return { success: false, error: guardErr.message, state: getState() };
    }

    if (!feedSetup.ok) {
      setStatus('connection_error', { errorMessage: feedSetup.reason });
      return { success: false, error: feedSetup.reason, state: getState() };
    }

    const previousStatus = runtimeState.status;
    setStatus('checking', { errorMessage: null });

    try {
      const checkRes = await autoUpdater.checkForUpdates();
      if (runtimeState.status === 'checking' && checkRes == null) {
        setStatus(previousStatus === 'checking' ? 'up_to_date' : previousStatus);
      }
      return { success: true, state: getState() };
    } catch (err) {
      const isNetworkIssue = !runtimeState.status || runtimeState.status === 'checking' || runtimeState.status === 'connection_error';
      if (isNetworkIssue) {
        setStatus('connection_error', {
          isOfflineFallback: Boolean(persisted.knownPolicy),
          errorMessage: 'فشل الاتصال بخادم التحديثات. يعمل البرنامج بشكل طبيعي في الوضع المحلي.',
        });
      }
      return { success: false, error: err?.message || 'فشل فحص التحديثات.', state: getState() };
    }
  }

  async function downloadUpdate() {
    if (!autoUpdater) {
      return { success: false, error: 'التحميل غير متاح خارج بيئة التطبيق المكتبي.' };
    }
    if (!runtimeState.updateAvailable || !runtimeState.latestVersion) {
      return { success: false, error: 'لا يوجد تحديث متاح للتحميل حالياً.' };
    }
    if (runtimeState.status === 'downloading') {
      return { success: false, error: 'جارٍ تحميل التحديث بالفعل.' };
    }

    try {
      const feedSetup = configureAutoUpdaterFeed(runtimeState.channel, runtimeState.betaFeedUrl);
      if (!feedSetup.ok) {
        setStatus('download_error', { errorMessage: feedSetup.reason });
        return { success: false, error: feedSetup.reason };
      }

      runtimeState.sessionDismissed = false;
      setStatus('downloading', {
        downloadProgress: 0,
        bytesTransferred: 0,
        errorMessage: null,
      });

      activeCancellationToken = CancellationTokenClass ? new CancellationTokenClass() : { cancel: () => {} };
      await autoUpdater.downloadUpdate(activeCancellationToken);
      return { success: true, state: getState() };
    } catch (err) {
      activeCancellationToken = null;
      const msg = String(err?.message || '');
      if (msg.toLowerCase().includes('cancel')) {
        setStatus('awaiting_confirmation', {
          downloadProgress: 0,
          bytesTransferred: 0,
          errorMessage: null,
        });
        return { success: false, cancelled: true, state: getState() };
      }
      if (runtimeState.status !== 'integrity_error') {
        setStatus('download_error', {
          errorMessage: 'فشل تحميل ملف التحديث. تأكد من اتصال الإنترنت وحاول مرة أخرى.',
        });
      }
      return { success: false, error: runtimeState.errorMessage || msg, state: getState() };
    }
  }

  function deferUpdate() {
    if (activeCancellationToken && typeof activeCancellationToken.cancel === 'function') {
      try {
        activeCancellationToken.cancel();
      } catch {}
      activeCancellationToken = null;
    }

    const nextStatus = runtimeState.updateAvailable
      ? (runtimeState.sha512Verified ? 'ready_to_install' : 'awaiting_confirmation')
      : 'up_to_date';

    setStatus(nextStatus, {
      sessionDismissed: true,
      downloadProgress: runtimeState.sha512Verified ? 100 : 0,
      bytesTransferred: runtimeState.sha512Verified ? runtimeState.bytesTotal : 0,
      bytesPerSecond: 0,
    });

    return { success: true, state: getState() };
  }

  async function installUpdate(installOptions = {}) {
    const forceBypassUnsavedCheck = Boolean(installOptions.forceBypassUnsavedCheck);
    const hasPendingEdits = Boolean(hasUnsavedEditsFlag || getHasUnsavedEdits());

    if (hasPendingEdits && !forceBypassUnsavedCheck) {
      return {
        success: false,
        requiresSaveConfirmation: true,
        error: 'توجد درجات أو تعديلات غير محفوظة حالياً. يرجى حفظ عملك أولاً قبل إعادة تشغيل البرنامج للتحديث.',
      };
    }

    if (!autoUpdater || runtimeState.status !== 'ready_to_install' || !downloadedFilePath) {
      return {
        success: false,
        error: 'التحديث غير جاهز للتثبيت بعد. يجب إكمال التحميل والتحقق من سلامة الملف أولاً.',
      };
    }

    // 1. Re-verify SHA-512 of installer file on disk immediately prior to launching NSIS installer
    const expectedSha = expectedSha512FromFeed || verifiedInstallerSha512;
    const preInstallShaCheck = verifyFileSha512(downloadedFilePath, expectedSha);
    if (!preInstallShaCheck.valid) {
      safeUnlink(downloadedFilePath);
      downloadedFilePath = null;
      verifiedInstallerSha512 = null;
      setStatus('integrity_error', {
        sha512Verified: false,
        downloadProgress: 0,
        errorMessage: preInstallShaCheck.reason,
      });
      return { success: false, error: preInstallShaCheck.reason };
    }

    // 2. Verify SQLite database location is outside installation folder
    if (db && typeof db.verifyDatabaseLocationSafe === 'function') {
      const loc = db.verifyDatabaseLocationSafe();
      if (!loc.safe) {
        return { success: false, error: loc.reason };
      }
    }

    // 3. Create verified pre-update backup (pauses writes, flushes WAL, VACUUM INTO, checks integrity & row counts)
    const updateAttemptId = `upd-${Date.now()}`;
    let backupRes = null;
    const schemaFrom = db && typeof db.getSchemaVersion === 'function' ? await db.getSchemaVersion() : 0;

    if (db && typeof db.createPreUpdateBackup === 'function') {
      backupRes = await db.createPreUpdateBackup({
        fromVersion: currentVersion,
        toVersion: runtimeState.latestVersion || 'unknown',
        label: 'pre-update',
        keepPausedForShutdown: true,
      });
      if (!backupRes || !backupRes.success) {
        return {
          success: false,
          error:
            backupRes?.error ||
            'تعذر إنشاء النسخة الاحتياطية السابقة للتحديث أو التحقق من سلامتها. تم إلغاء التثبيت حفاظاً على بيانات المدرسة.',
        };
      }
    }

    // 4. Write update history + pending post-update verification marker BEFORE closing DB
    const targetVersion = runtimeState.latestVersion || 'unknown';
    const historyEntry = {
      id: updateAttemptId,
      fromVersion: currentVersion,
      toVersion: targetVersion,
      channel: runtimeState.channel,
      policy: runtimeState.policy,
      status: 'installing',
      schemaVersionFrom: schemaFrom,
      schemaVersionTo: null,
      backupPath: backupRes?.backupPath || null,
      installerSha512: preInstallShaCheck.actualBase64,
      errorMessage: null,
      startedAt: new Date().toISOString(),
      completedAt: null,
    };

    if (db && typeof db.recordUpdateHistory === 'function') {
      try {
        await db.recordUpdateHistory(historyEntry);
      } catch (histErr) {
        console.warn('Could not record installing history entry:', histErr.message);
      }
    }

    const pendingVerification = {
      id: updateAttemptId,
      fromVersion: currentVersion,
      toVersion: targetVersion,
      channel: runtimeState.channel,
      policy: runtimeState.policy,
      fromSchemaVersion: schemaFrom,
      backupPath: backupRes?.backupPath || null,
      backupMetaPath: backupRes?.metaPath || null,
      installerPath: downloadedFilePath,
      installerSha512: preInstallShaCheck.actualBase64,
      previousExePath: process.execPath || null,
      bootAttempts: 0,
      status: 'installing',
      startedAt: historyEntry.startedAt,
    };

    try {
      fs.mkdirSync(userDataPath, { recursive: true, mode: 0o700 });
      fs.writeFileSync(pendingVerificationPath, JSON.stringify(pendingVerification, null, 2), {
        encoding: 'utf8',
        mode: 0o600,
      });
    } catch (markerErr) {
      if (db && typeof db.resumeWrites === 'function') db.resumeWrites();
      return {
        success: false,
        error: `تعذر تسجيل بيانات التحقق لما بعد التحديث: ${markerErr.message}`,
      };
    }

    // 5. Stop LAN server & cleanly close SQLite database before running Windows NSIS installer
    try {
      await stopBackgroundServicesBeforeInstall();
      if (db && typeof db._closeDb === 'function') {
        await db._closeDb();
      }
    } catch (closeErr) {
      safeUnlink(pendingVerificationPath);
      if (db && typeof db._reopenDb === 'function') db._reopenDb();
      if (db && typeof db.resumeWrites === 'function') db.resumeWrites();
      return {
        success: false,
        error: `تعذر إغلاق قاعدة البيانات بأمان قبل التثبيت: ${closeErr.message}`,
      };
    }

    // 6. Launch NSIS installer
    try {
      autoUpdater.quitAndInstall(false, true);
      return { success: true, backupPath: backupRes?.backupPath || null };
    } catch (installErr) {
      // Recover active process state if quitAndInstall throws synchronously
      try {
        if (db && typeof db._reopenDb === 'function') db._reopenDb();
        if (db && typeof db.resumeWrites === 'function') db.resumeWrites();
        if (db && typeof db.recordUpdateHistory === 'function') {
          await db.recordUpdateHistory({
            ...historyEntry,
            status: 'install_failed',
            errorMessage: installErr.message,
            completedAt: new Date().toISOString(),
          });
        }
      } catch {}
      safeUnlink(pendingVerificationPath);
      setStatus('download_error', {
        errorMessage: `تعذر بدء مثبت التحديث: ${installErr.message}. بياناتك ونسختك الاحتياطية محفوظة بأمان.`,
      });
      return { success: false, error: runtimeState.errorMessage };
    }
  }

  async function runStartupHealthCheck(healthCheckOptions = {}) {
    const dbInitError = healthCheckOptions.dbInitError || null;
    const simulatedBootCrash = Boolean(healthCheckOptions.simulatedBootCrash);

    if (!fs.existsSync(pendingVerificationPath)) {
      return { checked: false, status: 'idle' };
    }

    let pending;
    try {
      pending = JSON.parse(fs.readFileSync(pendingVerificationPath, 'utf8'));
    } catch {
      safeUnlink(pendingVerificationPath);
      return { checked: false, status: 'corrupt_marker_cleared' };
    }

    pending.bootAttempts = Number(pending.bootAttempts || 0) + 1;
    pending.lastBootAttemptAt = new Date().toISOString();
    try {
      fs.writeFileSync(pendingVerificationPath, JSON.stringify(pending, null, 2), { encoding: 'utf8', mode: 0o600 });
    } catch {}

    const repeatedCrash = pending.bootAttempts >= 2 || simulatedBootCrash;
    let integrityOk = false;
    let currentSchemaVer = 0;
    let failureReason = dbInitError ? String(dbInitError) : null;

    if (!repeatedCrash && !failureReason && db && typeof db.checkDatabaseIntegrity === 'function') {
      try {
        const integrityRes = await db.checkDatabaseIntegrity();
        integrityOk = Boolean(integrityRes && integrityRes.ok);
        currentSchemaVer = typeof db.getSchemaVersion === 'function' ? await db.getSchemaVersion() : 0;
        if (!integrityOk) {
          failureReason = 'فشل فحص السلامة الهيكلية لقاعدة البيانات بعد التحديث.';
        } else if (currentSchemaVer < Number(pending.fromSchemaVersion || 0)) {
          failureReason = 'إصدار مخطط قاعدة البيانات بعد التحديث أقل من المتوقع.';
          integrityOk = false;
        }
      } catch (err) {
        failureReason = err.message || 'تعذر التحقق من سلامة قاعدة البيانات بعد التحديث.';
        integrityOk = false;
      }
    } else if (repeatedCrash && !failureReason) {
      failureReason = 'تكرر فشل إقلاع النسخة الجديدة أثناء التحقق التلقائي.';
    }

    if (failureReason || !integrityOk) {
      // Automatic DB recovery using verified pre-update backup
      let restoreResult = null;
      const candidateBackup =
        pending.backupPath && fs.existsSync(pending.backupPath)
          ? pending.backupPath
          : (db && typeof db.listPreUpdateBackups === 'function' ? db.listPreUpdateBackups()[0]?.backupPath : null);

      if (candidateBackup && db && typeof db.restorePreUpdateBackup === 'function') {
        restoreResult = await db.restorePreUpdateBackup(candidateBackup, {
          skipInitDb: Boolean(healthCheckOptions.skipInitDbOnRecovery),
        });
      }

      const manualRollbackSteps = [
        `تم الحفاظ على قاعدة بيانات المدرسة في المسار المستقل: ${db && typeof db._getDbPath === 'function' ? db._getDbPath() : userDataPath}`,
        candidateBackup
          ? `تم استخدام النسخة الاحتياطية المحققة: ${candidateBackup}`
          : 'يمكنك استعادة آخر نسخة احتياطية من مجلد update-backups داخل بيانات التطبيق.',
        `للتراجع اليدوي لملف التشغيل إلى الإصدار ${pending.fromVersion}: قم بتشغيل مثبت الإصدار السابق (${pending.fromVersion}) من مستودع التحديثات الرسمي أو أرشيف الإدارة دون حذف مجلد SchoolGrades في AppData.`,
      ];

      const recoveryStatus = {
        needed: true,
        recovered: Boolean(restoreResult && restoreResult.success),
        reason: failureReason,
        restoredFromBackup: restoreResult?.success ? candidateBackup : null,
        restoreError: restoreResult && !restoreResult.success ? restoreResult.error : null,
        previousVersion: pending.fromVersion,
        failedVersion: pending.toVersion,
        manualRollbackSteps,
        timestamp: new Date().toISOString(),
      };

      persisted.recoveryStatus = recoveryStatus;
      savePersistedState(persisted);

      if (db && typeof db.recordUpdateHistory === 'function') {
        try {
          await db.recordUpdateHistory({
            id: pending.id || `upd-rec-${Date.now()}`,
            fromVersion: pending.fromVersion,
            toVersion: pending.toVersion,
            channel: pending.channel || 'stable',
            policy: pending.policy || 'normal',
            status: recoveryStatus.recovered ? 'rolled_back' : 'recovery_failed',
            schemaVersionFrom: pending.fromSchemaVersion,
            schemaVersionTo: currentSchemaVer,
            backupPath: candidateBackup || null,
            installerSha512: pending.installerSha512 || null,
            errorMessage: failureReason,
            startedAt: pending.startedAt,
            completedAt: recoveryStatus.timestamp,
          });
        } catch {}
      }

      safeUnlink(pendingVerificationPath);
      runtimeState.recoveryStatus = recoveryStatus;
      onStatusChanged(getState());

      return {
        checked: true,
        status: recoveryStatus.recovered ? 'recovered' : 'recovery_failed',
        recoveryStatus,
      };
    }

    // Boot & DB integrity succeeded!
    const completedAt = new Date().toISOString();
    const versionMatchesTarget = compareSemver(currentVersion, pending.toVersion) >= 0;
    const finalHistoryStatus = versionMatchesTarget ? 'succeeded' : 'cancelled_or_unchanged';

    if (db && typeof db.recordUpdateHistory === 'function') {
      try {
        await db.recordUpdateHistory({
          id: pending.id || `upd-ok-${Date.now()}`,
          fromVersion: pending.fromVersion,
          toVersion: pending.toVersion,
          channel: pending.channel || 'stable',
          policy: pending.policy || 'normal',
          status: finalHistoryStatus,
          schemaVersionFrom: pending.fromSchemaVersion,
          schemaVersionTo: currentSchemaVer,
          backupPath: pending.backupPath || null,
          installerSha512: pending.installerSha512 || null,
          errorMessage: versionMatchesTarget ? null : 'لم يتغير رقم الإصدار بعد إعادة التشغيل (قد يكون التثبيت قد أُلغي يدوياً).',
          startedAt: pending.startedAt,
          completedAt,
        });
      } catch {}
    }

    // IMPORTANT: Prune older pre-update backups ONLY AFTER new version booted and verified DB integrity
    let pruneResult = { kept: 0, deleted: 0 };
    if (versionMatchesTarget && db && typeof db.prunePreUpdateBackups === 'function') {
      pruneResult = db.prunePreUpdateBackups(cfg.preUpdateBackupKeepCount || 5);
    }

    if (versionMatchesTarget) {
      persisted.knownPolicy = null;
      persisted.recoveryStatus = null;
      savePersistedState(persisted);
      runtimeState.recoveryStatus = null;
    }

    safeUnlink(pendingVerificationPath);
    onStatusChanged(getState());

    return {
      checked: true,
      status: finalHistoryStatus,
      pruneResult,
      schemaVersion: currentSchemaVer,
    };
  }

  function setChannel(nextChannel, betaFeedUrlInput = undefined) {
    const channel = nextChannel === 'beta' ? 'beta' : 'stable';
    const nextBetaUrl =
      betaFeedUrlInput !== undefined ? String(betaFeedUrlInput || '').trim() : persisted.betaFeedUrl;

    if (channel === 'beta' && nextBetaUrl) {
      updateConfig.assertBetaNeverTargetsPublicRepo('beta', { url: nextBetaUrl });
      const check = updateConfig.validateFeedUrl(nextBetaUrl, { allowLocalTestHttp: process.env.NODE_ENV === 'test' });
      if (!check.valid) {
        throw new Error(check.reason);
      }
    }

    persisted.channel = channel;
    if (betaFeedUrlInput !== undefined) {
      persisted.betaFeedUrl = nextBetaUrl;
    }
    savePersistedState(persisted);

    runtimeState = {
      ...runtimeState,
      channel,
      betaFeedUrl: persisted.betaFeedUrl,
      errorMessage: null,
    };
    onStatusChanged(getState());
    return getState();
  }

  function setUnsavedEditsFlag(hasUnsaved) {
    hasUnsavedEditsFlag = Boolean(hasUnsaved);
    return { hasUnsavedEdits: hasUnsavedEditsFlag };
  }

  function clearRecoveryBanner() {
    persisted.recoveryStatus = null;
    savePersistedState(persisted);
    runtimeState.recoveryStatus = null;
    onStatusChanged(getState());
    return { success: true };
  }

  async function getHistory() {
    const history = db && typeof db.getUpdateHistory === 'function' ? await db.getUpdateHistory(30) : [];
    const backups = db && typeof db.listPreUpdateBackups === 'function' ? db.listPreUpdateBackups() : [];
    const schemaVersion = db && typeof db.getSchemaVersion === 'function' ? await db.getSchemaVersion() : 0;
    const migrations = db && typeof db.getAppliedMigrations === 'function' ? await db.getAppliedMigrations() : [];
    const dbLocation = db && typeof db.verifyDatabaseLocationSafe === 'function' ? db.verifyDatabaseLocationSafe() : null;
    return {
      history,
      backups,
      schemaVersion,
      migrations,
      dbLocation,
    };
  }

  async function rollbackDatabaseBackup(backupPath) {
    if (!db || typeof db.restorePreUpdateBackup !== 'function') {
      return { success: false, error: 'خدمة استعادة النسخة الاحتياطية غير متاحة.' };
    }
    const res = await db.restorePreUpdateBackup(backupPath);
    if (res.success && db && typeof db.recordUpdateHistory === 'function') {
      try {
        await db.recordUpdateHistory({
          id: `upd-manual-rb-${Date.now()}`,
          fromVersion: currentVersion,
          toVersion: currentVersion,
          channel: runtimeState.channel,
          policy: 'normal',
          status: 'manual_db_rollback',
          schemaVersionFrom: res.schemaVersion,
          schemaVersionTo: res.schemaVersion,
          backupPath,
          errorMessage: null,
          startedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
        });
      } catch {}
    }
    return res;
  }

  return {
    getState,
    checkForUpdates,
    downloadUpdate,
    deferUpdate,
    installUpdate,
    runStartupHealthCheck,
    setChannel,
    setUnsavedEditsFlag,
    clearRecoveryBanner,
    getHistory,
    rollbackDatabaseBackup,
    _paths: { stateFilePath, pendingVerificationPath },
  };
}

module.exports = {
  createUpdaterService,
  parseSemver,
  compareSemver,
  isPrereleaseVersion,
  verifyFileSha512,
  normalizeSha512ToBuffer,
};
