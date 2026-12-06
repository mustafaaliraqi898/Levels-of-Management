const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.join(__dirname, '..', 'config', 'update-config.json');

const UPDATE_STATUS_LABELS_AR = Object.freeze({
  checking: 'جارٍ فحص التحديثات',
  up_to_date: 'البرنامج محدّث',
  update_available: 'يوجد تحديث جديد',
  awaiting_confirmation: 'في انتظار موافقة المستخدم',
  downloading: 'جارٍ تحميل التحديث',
  downloaded: 'اكتمل التحميل',
  ready_to_install: 'التحديث جاهز للتثبيت',
  connection_error: 'فشل الاتصال',
  download_error: 'فشل التحميل',
  integrity_error: 'تعذر التحقق من سلامة الملف',
});

const UPDATE_POLICY_LABELS_AR = Object.freeze({
  normal: 'تحديث اعتيادي (اختياري)',
  security: 'تحديث أمني (إلزامي خلال 7 أيام)',
  critical: 'تحديث حرج لحماية البيانات',
});

function getUpdateConfig() {
  const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  return {
    provider: String(raw.provider || 'github'),
    owner: String(raw.owner || 'mustafaaliraqi898'),
    updatesRepo: String(raw.updatesRepo || 'SchoolGrades-Updates'),
    sourceRepo: String(raw.sourceRepo || 'SchoolGrades'),
    updatesRepoUrl: String(raw.updatesRepoUrl || 'https://github.com/mustafaaliraqi898/SchoolGrades-Updates'),
    defaultChannel: raw.defaultChannel === 'beta' ? 'beta' : 'stable',
    autoDownload: false,
    autoInstallOnAppQuit: false,
    allowDowngrade: false,
    securityGraceDays: Number(raw.securityGraceDays || 7),
    preUpdateBackupKeepCount: Number(raw.preUpdateBackupKeepCount || 5),
    requireHttps: raw.requireHttps !== false,
    requireSha512Verification: raw.requireSha512Verification !== false,
  };
}

function getStatusLabelArabic(statusCode) {
  return UPDATE_STATUS_LABELS_AR[statusCode] || UPDATE_STATUS_LABELS_AR.up_to_date;
}

function validateFeedUrl(urlString, options = {}) {
  if (!urlString || typeof urlString !== 'string') {
    return { valid: false, reason: 'رابط خادم التحديثات غير محدد.' };
  }
  try {
    const parsed = new URL(urlString.trim());
    const allowLocalTestHttp = Boolean(options.allowLocalTestHttp || process.env.NODE_ENV === 'test');
    if (parsed.protocol === 'https:') {
      if (parsed.username || parsed.password) {
        return { valid: false, reason: 'رابط التحديث يحتوي على بيانات اعتماد غير آمنة.' };
      }
      return { valid: true, url: parsed.href };
    }
    if (
      allowLocalTestHttp &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    ) {
      return { valid: true, url: parsed.href };
    }
    return { valid: false, reason: 'يجب استخدام اتصال HTTPS مشفّر فقط للوصول إلى التحديثات.' };
  } catch {
    return { valid: false, reason: 'صيغة رابط خادم التحديثات غير صالحة.' };
  }
}

function assertBetaNeverTargetsPublicRepo(channel, feedOrRepoConfig = {}) {
  if (channel !== 'beta') return true;
  const cfg = getUpdateConfig();
  const publicRepoFull = `${cfg.owner}/${cfg.updatesRepo}`.toLowerCase();
  const targetRepoFull = feedOrRepoConfig.owner && feedOrRepoConfig.repo
    ? `${feedOrRepoConfig.owner}/${feedOrRepoConfig.repo}`.toLowerCase()
    : '';
  const targetUrl = String(feedOrRepoConfig.url || '').toLowerCase();

  if (
    targetRepoFull === publicRepoFull ||
    targetUrl.includes(`/${publicRepoFull}`) ||
    targetUrl.includes(cfg.updatesRepo.toLowerCase())
  ) {
    throw new Error('ممنوع أمنياً توجيه قناة التجربة (Beta) إلى مستودع التحديثات العام.');
  }
  return true;
}

function sanitizeReleaseNotesText(rawNotes) {
  if (!rawNotes) return '';
  let text = Array.isArray(rawNotes)
    ? rawNotes
        .map((item) => (typeof item === 'string' ? item : `${item?.version || ''}: ${item?.note || ''}`))
        .join('\n')
    : String(rawNotes);

  // Strip structured metadata HTML comments before displaying to users
  text = text.replace(/<!--\s*SCHOOLGRADES_UPDATE_META:[\s\S]*?-->/gi, '');
  // Convert basic HTML breaks/lists cleanly and strip any tags safely
  text = text
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|li|div|h[1-6])\s*>/gi, '\n')
    .replace(/<\s*li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text;
}

function parseUpdatePolicyMetadata(releaseNotesInput, releaseDateIso = null, configOverride = null) {
  const cfg = configOverride || getUpdateConfig();
  const rawText = Array.isArray(releaseNotesInput)
    ? releaseNotesInput.map((item) => (typeof item === 'string' ? item : String(item?.note || ''))).join('\n')
    : String(releaseNotesInput || '');

  let parsedMeta = null;
  const commentMatch = rawText.match(/<!--\s*SCHOOLGRADES_UPDATE_META:\s*(\{[\s\S]*?\})\s*-->/i);
  if (commentMatch && commentMatch[1]) {
    try {
      parsedMeta = JSON.parse(commentMatch[1]);
    } catch {
      parsedMeta = null;
    }
  }

  let policy = 'normal';
  if (parsedMeta && (parsedMeta.policy === 'security' || parsedMeta.policy === 'critical' || parsedMeta.policy === 'normal')) {
    policy = parsedMeta.policy;
  } else if (/\[POLICY:\s*CRITICAL\]/i.test(rawText)) {
    policy = 'critical';
  } else if (/\[POLICY:\s*SECURITY\]/i.test(rawText)) {
    policy = 'security';
  }

  const graceDays =
    policy === 'security'
      ? Math.max(1, Number(parsedMeta?.graceDays || cfg.securityGraceDays || 7))
      : 0;

  const parsedReleaseMs = releaseDateIso ? Date.parse(releaseDateIso) : NaN;
  const effectiveReleaseMs = Number.isFinite(parsedReleaseMs) ? parsedReleaseMs : Date.now();
  const graceDeadline =
    policy === 'security'
      ? new Date(effectiveReleaseMs + graceDays * 24 * 60 * 60 * 1000).toISOString()
      : null;

  return {
    policy,
    policyLabelAr: UPDATE_POLICY_LABELS_AR[policy],
    mandatory: policy === 'security' || policy === 'critical',
    graceDays,
    releaseDate: new Date(effectiveReleaseMs).toISOString(),
    graceDeadline,
    summary: typeof parsedMeta?.summary === 'string' ? parsedMeta.summary.trim() : '',
    cleanNotes: sanitizeReleaseNotesText(releaseNotesInput),
  };
}

function computeGraceStatus(policyMeta, nowMs = Date.now()) {
  if (!policyMeta || policyMeta.policy === 'normal') {
    return { mandatoryActive: false, graceExpired: false, remainingDays: null, remainingHours: null };
  }
  if (policyMeta.policy === 'critical') {
    return { mandatoryActive: true, graceExpired: true, remainingDays: 0, remainingHours: 0 };
  }
  const deadlineMs = policyMeta.graceDeadline ? Date.parse(policyMeta.graceDeadline) : NaN;
  if (!Number.isFinite(deadlineMs)) {
    return { mandatoryActive: true, graceExpired: false, remainingDays: policyMeta.graceDays || 7, remainingHours: (policyMeta.graceDays || 7) * 24 };
  }
  const diffMs = deadlineMs - nowMs;
  if (diffMs <= 0) {
    return { mandatoryActive: true, graceExpired: true, remainingDays: 0, remainingHours: 0 };
  }
  const remainingHours = Math.ceil(diffMs / (60 * 60 * 1000));
  const remainingDays = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  return {
    mandatoryActive: true,
    graceExpired: false,
    remainingDays,
    remainingHours,
  };
}

module.exports = {
  CONFIG_PATH,
  UPDATE_STATUS_LABELS_AR,
  UPDATE_POLICY_LABELS_AR,
  getUpdateConfig,
  getStatusLabelArabic,
  validateFeedUrl,
  assertBetaNeverTargetsPublicRepo,
  sanitizeReleaseNotesText,
  parseUpdatePolicyMetadata,
  computeGraceStatus,
};
