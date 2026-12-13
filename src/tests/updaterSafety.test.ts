import assert from 'node:assert';
import crypto from 'node:crypto';
import EventEmitter from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const db = require('../../electron/database.cjs');
const dbMigrations = require('../../electron/db-migrations.cjs');
const updateConfig = require('../../electron/update-config.cjs');
const {
  createUpdaterService,
  compareSemver,
  verifyFileSha512,
} = require('../../electron/updater-service.cjs');

class MockCancellationToken {
  cancelled = false;
  cancel() {
    this.cancelled = true;
  }
}

class MockAutoUpdater extends EventEmitter {
  autoDownload = true;
  autoInstallOnAppQuit = true;
  allowDowngrade = false;
  allowPrerelease = false;
  feedConfig: any = null;
  checkBehavior: (updater: MockAutoUpdater) => Promise<any> = async () => null;
  downloadBehavior: (updater: MockAutoUpdater, token: MockCancellationToken) => Promise<void> = async () => {};
  quitAndInstallBehavior: (isSilent: boolean, isForceRunAfter: boolean) => void = () => {};

  setFeedURL(cfg: any) {
    this.feedConfig = cfg;
  }

  async checkForUpdates() {
    this.emit('checking-for-update');
    return this.checkBehavior(this);
  }

  async downloadUpdate(token: MockCancellationToken) {
    return this.downloadBehavior(this, token);
  }

  quitAndInstall(isSilent: boolean, isForceRunAfter: boolean) {
    return this.quitAndInstallBehavior(isSilent, isForceRunAfter);
  }
}

async function resetCleanTestDb() {
  await db._closeDb();
  const testDataDir = path.join(process.cwd(), '.test-data');
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
  fs.mkdirSync(testDataDir, { recursive: true });
  db._reopenDb();
  await db.initDb();
  return testDataDir;
}

async function seedSchoolRecords() {
  await db.upsertYear({ id: 'ay-2026', name: '2025-2026', isCurrent: true });
  await db.upsertClass({
    id: 'cls-1',
    name: 'الخامس العلمي',
    stage: 'إعدادي',
    order: 1,
    academicYearId: 'ay-2026',
    isArchived: false,
  });
  await db.upsertSection({ id: 'sec-a', classId: 'cls-1', name: 'أ' });
  await db.upsertSubject({
    id: 'sub-math',
    classId: 'cls-1',
    name: 'الرياضيات',
    maxScore: 100,
    passScore: 50,
    order: 1,
  });
  await db.upsertStudent({
    id: 'stu-1',
    name: 'علي محمد جاسم',
    registrationNumber: '1001',
    fatherPhone: '07701234567',
    seatNumber: 1,
    academicYearId: 'ay-2026',
    classId: 'cls-1',
    sectionId: 'sec-a',
    gender: 'male',
    status: 'regular',
    isGeneralExempt: false,
    individualExemptions: [],
  });
  await db.upsertGrade({
    id: 'ay-2026_cls-1_sec-a_sub-math_stu-1',
    academicYearId: 'ay-2026',
    classId: 'cls-1',
    sectionId: 'sec-a',
    subjectId: 'sub-math',
    studentId: 'stu-1',
    term1Score: 90,
    midtermScore: 95,
    term2Score: 91,
    termYearlyScore: 92,
    finalExamScore: 94,
    finalScore: 93,
    secondRoundScore: null,
    secondRoundFinalScore: null,
    secondRoundDate: null,
    lastUpdated: new Date().toISOString(),
    auditHistory: [],
    isIndividualExempt: false,
  });
  await db.saveSettings('app_settings', {
    schoolName: 'ثانوية التفوق النموذجية',
    directorName: 'الأستاذ أحمد كريم',
    roundingRule: 'standard',
  });
}

async function runUpdaterSafetyTests() {
  process.env.NODE_ENV = 'test';
  console.log('--------------------------------------------------');
  console.log('🔄 Running Comprehensive Auto-Updater & DB Safety Tests...');
  console.log('--------------------------------------------------\n');

  let passedCount = 0;
  let failedCount = 0;

  async function test(name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      console.log(`  ✅ PASSED: ${name}`);
      passedCount++;
    } catch (err: any) {
      console.error(`  ❌ FAILED: ${name}`);
      console.error(`     ${err?.stack || err?.message || err}`);
      failedCount++;
    }
  }

  await test('0. Config isolation, HTTPS enforcement, Beta repo guard & 10 Arabic UI labels', () => {
    const cfg = updateConfig.getUpdateConfig();
    assert.strictEqual(cfg.owner, 'mustafaaliraqi898');
    assert.strictEqual(cfg.updatesRepo, 'SchoolGrades-Updates');
    assert.strictEqual(cfg.sourceRepo, 'SchoolGrades');
    assert.strictEqual(cfg.autoDownload, false);
    assert.strictEqual(cfg.autoInstallOnAppQuit, false);
    assert.strictEqual(cfg.securityGraceDays, 7);
    assert.strictEqual(cfg.preUpdateBackupKeepCount, 5);

    assert.strictEqual(updateConfig.validateFeedUrl('http://evil.example.com/updates', { allowLocalTestHttp: false }).valid, false);
    assert.strictEqual(updateConfig.validateFeedUrl('https://github.com/mustafaaliraqi898/SchoolGrades-Updates').valid, true);

    assert.throws(
      () => updateConfig.assertBetaNeverTargetsPublicRepo('beta', { url: 'https://github.com/mustafaaliraqi898/SchoolGrades-Updates' }),
      /ممنوع أمنياً/
    );

    const requiredStatuses = [
      ['checking', 'جارٍ فحص التحديثات'],
      ['up_to_date', 'البرنامج محدّث'],
      ['update_available', 'يوجد تحديث جديد'],
      ['awaiting_confirmation', 'في انتظار موافقة المستخدم'],
      ['downloading', 'جارٍ تحميل التحديث'],
      ['downloaded', 'اكتمل التحميل'],
      ['ready_to_install', 'التحديث جاهز للتثبيت'],
      ['connection_error', 'فشل الاتصال'],
      ['download_error', 'فشل التحميل'],
      ['integrity_error', 'تعذر التحقق من سلامة الملف'],
    ];
    for (const [code, label] of requiredStatuses) {
      assert.strictEqual(updateConfig.getStatusLabelArabic(code), label);
    }
  });

  await test('1. Upgrade path detection (1.0.0 -> 1.1.0), downgrade protection & prerelease rejection', async () => {
    const testDir = await resetCleanTestDb();
    assert.strictEqual(compareSemver('1.1.0', '1.0.0'), 1);
    assert.strictEqual(compareSemver('1.0.0', '1.0.0'), 0);
    assert.strictEqual(compareSemver('1.2.0', '1.2.0-beta.1'), 1);

    const mockUpdater = new MockAutoUpdater();
    mockUpdater.checkBehavior = async (u) => {
      u.emit('update-available', {
        version: '1.1.0',
        releaseDate: '2026-12-01T10:00:00Z',
        releaseNotes: 'تحسين طباعة بطاقة الدرجات',
        files: [{ sha512: 'A'.repeat(86) + '==', size: 75_000_000 }],
      });
    };

    const service = createUpdaterService({
      db,
      userDataPath: testDir,
      currentVersion: '1.0.0',
      autoUpdater: mockUpdater,
      CancellationToken: MockCancellationToken,
    });

    assert.strictEqual(mockUpdater.autoDownload, false);
    assert.strictEqual(mockUpdater.autoInstallOnAppQuit, false);

    const res = await service.checkForUpdates({ manual: true });
    assert.strictEqual(res.success, true);
    const state = service.getState();
    assert.strictEqual(state.updateAvailable, true);
    assert.strictEqual(state.latestVersion, '1.1.0');
    assert.strictEqual(state.status, 'awaiting_confirmation');
    assert.strictEqual(state.statusLabelAr, 'في انتظار موافقة المستخدم');

    // Prerelease ignored on stable
    mockUpdater.checkBehavior = async (u) => {
      u.emit('update-available', { version: '1.2.0-beta.1', releaseNotes: 'beta' });
    };
    await service.checkForUpdates({ manual: true });
    assert.strictEqual(service.getState().status, 'up_to_date');
    assert.strictEqual(service.getState().updateAvailable, false);
  });

  await test('2. User declining/deferring update ("لاحقاً") suppresses download & session nagging', async () => {
    const testDir = await resetCleanTestDb();
    const mockUpdater = new MockAutoUpdater();
    let downloadCalled = false;
    mockUpdater.downloadBehavior = async () => {
      downloadCalled = true;
    };
    mockUpdater.checkBehavior = async (u) => {
      u.emit('update-available', {
        version: '1.1.0',
        releaseNotes: 'تحديث اختياري',
        files: [{ sha512: 'A'.repeat(86) + '==', size: 1024 }],
      });
    };

    const service = createUpdaterService({
      db,
      userDataPath: testDir,
      currentVersion: '1.0.0',
      autoUpdater: mockUpdater,
      CancellationToken: MockCancellationToken,
    });

    await service.checkForUpdates({ manual: false });
    const deferRes = service.deferUpdate();
    assert.strictEqual(deferRes.success, true);
    assert.strictEqual(downloadCalled, false);
    assert.strictEqual(service.getState().sessionDismissed, true);
    assert.strictEqual(service.getState().status, 'awaiting_confirmation');
  });

  await test('3. User approves download: progress tracking, SHA-512 verification & ready_to_install', async () => {
    const testDir = await resetCleanTestDb();
    await seedSchoolRecords();
    const installerPath = path.join(testDir, 'SchoolGrades-Setup-1.1.0.exe');
    const installerBytes = Buffer.from('MZ-VALID-NSIS-INSTALLER-PAYLOAD-1.1.0');
    fs.writeFileSync(installerPath, installerBytes);
    const expectedSha512 = crypto.createHash('sha512').update(installerBytes).digest('base64');

    const mockUpdater = new MockAutoUpdater();
    mockUpdater.checkBehavior = async (u) => {
      u.emit('update-available', {
        version: '1.1.0',
        releaseDate: '2026-12-01T10:00:00Z',
        releaseNotes: 'ملاحظات الإصدار الجديد',
        files: [{ sha512: expectedSha512, size: installerBytes.length }],
      });
    };
    mockUpdater.downloadBehavior = async (u) => {
      u.emit('download-progress', { percent: 45, transferred: 15, total: installerBytes.length, bytesPerSecond: 1000 });
      u.emit('update-downloaded', {
        version: '1.1.0',
        downloadedFile: installerPath,
        files: [{ sha512: expectedSha512, size: installerBytes.length }],
      });
    };

    const observedStatuses: string[] = [];
    const service = createUpdaterService({
      db,
      userDataPath: testDir,
      currentVersion: '1.0.0',
      autoUpdater: mockUpdater,
      CancellationToken: MockCancellationToken,
      onStatusChanged: (s: any) => observedStatuses.push(s.status),
    });

    await service.checkForUpdates({ manual: true });
    const dlRes = await service.downloadUpdate();
    assert.strictEqual(dlRes.success, true);
    const state = service.getState();
    assert.strictEqual(state.status, 'ready_to_install');
    assert.strictEqual(state.statusLabelAr, 'التحديث جاهز للتثبيت');
    assert.strictEqual(state.sha512Verified, true);
    assert.ok(observedStatuses.includes('downloading'));
    assert.ok(observedStatuses.includes('downloaded'));
    assert.ok(observedStatuses.includes('ready_to_install'));
  });

  await test('4 & 5. Network disconnect mid-download & download failure stay safe and recoverable', async () => {
    const testDir = await resetCleanTestDb();
    await seedSchoolRecords();
    const mockUpdater = new MockAutoUpdater();
    mockUpdater.checkBehavior = async (u) => {
      u.emit('update-available', {
        version: '1.1.0',
        files: [{ sha512: 'A'.repeat(86) + '==', size: 50000 }],
      });
    };
    mockUpdater.downloadBehavior = async (u) => {
      u.emit('download-progress', { percent: 32, transferred: 16000, total: 50000, bytesPerSecond: 500 });
      throw new Error('ERR_INTERNET_DISCONNECTED');
    };

    const service = createUpdaterService({
      db,
      userDataPath: testDir,
      currentVersion: '1.0.0',
      autoUpdater: mockUpdater,
      CancellationToken: MockCancellationToken,
    });

    await service.checkForUpdates({ manual: true });
    const dlRes = await service.downloadUpdate();
    assert.strictEqual(dlRes.success, false);
    assert.strictEqual(service.getState().status, 'download_error');
    assert.strictEqual(service.getState().statusLabelAr, 'فشل التحميل');

    // Database intact
    const stu = await db.get('SELECT name FROM students WHERE id = ?', ['stu-1']);
    assert.strictEqual(stu.name, 'علي محمد جاسم');
  });

  await test('6. Corrupted SHA-512 hash rejects update and deletes untrusted file immediately', async () => {
    const testDir = await resetCleanTestDb();
    const badInstallerPath = path.join(testDir, 'corrupted-setup.exe');
    fs.writeFileSync(badInstallerPath, Buffer.from('TAMPERED_OR_CORRUPT_BINARY'));
    const expectedGoodSha = crypto.createHash('sha512').update(Buffer.from('ORIGINAL_BINARY')).digest('base64');

    const mockUpdater = new MockAutoUpdater();
    mockUpdater.checkBehavior = async (u) => {
      u.emit('update-available', {
        version: '1.1.0',
        files: [{ sha512: expectedGoodSha, size: 128 }],
      });
    };
    mockUpdater.downloadBehavior = async (u) => {
      u.emit('update-downloaded', {
        version: '1.1.0',
        downloadedFile: badInstallerPath,
        files: [{ sha512: expectedGoodSha, size: 128 }],
      });
    };

    const service = createUpdaterService({
      db,
      userDataPath: testDir,
      currentVersion: '1.0.0',
      autoUpdater: mockUpdater,
      CancellationToken: MockCancellationToken,
    });

    await service.checkForUpdates({ manual: true });
    await service.downloadUpdate();

    assert.strictEqual(service.getState().status, 'integrity_error');
    assert.strictEqual(service.getState().statusLabelAr, 'تعذر التحقق من سلامة الملف');
    assert.strictEqual(service.getState().sha512Verified, false);
    assert.strictEqual(fs.existsSync(badInstallerPath), false, 'Corrupted file must be deleted');

    const installAttempt = await service.installUpdate();
    assert.strictEqual(installAttempt.success, false);
  });

  await test('7. Unsaved grade-entry guard & quitAndInstall failure recovery preserve DB & backups', async () => {
    const testDir = await resetCleanTestDb();
    await seedSchoolRecords();
    const installerPath = path.join(testDir, 'valid-1.1.0.exe');
    const bytes = Buffer.from('VALID_INSTALLER_1_1_0');
    fs.writeFileSync(installerPath, bytes);
    const sha = crypto.createHash('sha512').update(bytes).digest('base64');

    const mockUpdater = new MockAutoUpdater();
    mockUpdater.checkBehavior = async (u) => {
      u.emit('update-available', { version: '1.1.0', files: [{ sha512: sha, size: bytes.length }] });
    };
    mockUpdater.downloadBehavior = async (u) => {
      u.emit('update-downloaded', { version: '1.1.0', downloadedFile: installerPath, files: [{ sha512: sha }] });
    };
    mockUpdater.quitAndInstallBehavior = () => {
      throw new Error('NSIS_SPAWN_FAILED');
    };

    const service = createUpdaterService({
      db,
      userDataPath: testDir,
      currentVersion: '1.0.0',
      autoUpdater: mockUpdater,
      CancellationToken: MockCancellationToken,
    });

    await service.checkForUpdates({ manual: true });
    await service.downloadUpdate();

    // Grade entry active guard blocks abrupt install
    service.setUnsavedEditsFlag(true);
    const blockedRes = await service.installUpdate();
    assert.strictEqual(blockedRes.success, false);
    assert.strictEqual(blockedRes.requiresSaveConfirmation, true);

    // After confirmation, quitAndInstall throws -> recovers DB cleanly & pre-update backup exists
    service.setUnsavedEditsFlag(false);
    const failInstallRes = await service.installUpdate();
    assert.strictEqual(failInstallRes.success, false);
    assert.strictEqual(db.isWritesPaused(), false, 'DB writes must resume if quitAndInstall throws');

    const backups = db.listPreUpdateBackups();
    assert.ok(backups.length >= 1, 'Verified pre-update backup must exist');
    assert.strictEqual(backups[0].verified, true);
    const stu = await db.get('SELECT name FROM students WHERE id = ?', ['stu-1']);
    assert.strictEqual(stu.name, 'علي محمد جاسم');
  });

  await test('8. SQLite DB migration failure rolls back transaction & preserves all student grades', async () => {
    await resetCleanTestDb();
    await seedSchoolRecords();

    // Remove migration 2 temporarily to simulate upgrading from v1 -> v2 with a failing migration
    await db.run('DELETE FROM schema_migrations WHERE version = 2', [], { internalBypass: true });
    (global as any).__simulateMigrationFailureVersion = 2;
    try {
      await assert.rejects(
        () => db.initDb(),
        /Simulated migration failure at version 2/
      );
    } finally {
      delete (global as any).__simulateMigrationFailureVersion;
    }

    // Re-init cleanly without failure simulation & confirm zero data loss
    await db.initDb();
    const gradeRow = await db.get('SELECT term1Score, finalScore FROM grades WHERE studentId = ?', ['stu-1']);
    assert.strictEqual(gradeRow.term1Score, 90);
    assert.strictEqual(gradeRow.finalScore, 93);
    const schemaVer = await db.getSchemaVersion();
    assert.strictEqual(schemaVer, dbMigrations.getLatestDefinedSchemaVersion());
  });

  await test('9 & 10. Boot crash / corruption triggers pre-update backup restoration, retains 5 backups only post-verification & preserves student data', async () => {
    const testDir = await resetCleanTestDb();
    await seedSchoolRecords();

    // Create 6 verified pre-update backups (must NOT be pruned before new version verifies boot)
    const createdPaths: string[] = [];
    for (let i = 1; i <= 6; i++) {
      const b = await db.createPreUpdateBackup({
        fromVersion: `1.0.${i - 1}`,
        toVersion: `1.0.${i}`,
      });
      assert.strictEqual(b.success, true);
      createdPaths.push(b.backupPath);
    }
    assert.strictEqual(db.listPreUpdateBackups().length, 6, 'Backups must not be pruned prior to post-update verification');

    // Schema compatibility check: refuse incompatible newer backup schema (v99)
    const incompat = dbMigrations.isBackupSchemaCompatible(99, 2);
    assert.strictEqual(incompat.compatible, false);

    // Mutate student DB (simulating destructive bad update corruption), then simulate 2nd boot crash
    await db.run('DELETE FROM grades', [], { internalBypass: true });
    const emptyGrades = await db.get('SELECT count(*) as cnt FROM grades');
    assert.strictEqual(emptyGrades.cnt, 0);

    const latestBackup = db.listPreUpdateBackups()[0].backupPath;
    fs.writeFileSync(
      path.join(testDir, 'pending-update-verification.json'),
      JSON.stringify({
        id: 'upd-crash-test',
        fromVersion: '1.0.0',
        toVersion: '1.1.0',
        channel: 'stable',
        policy: 'normal',
        fromSchemaVersion: 2,
        backupPath: latestBackup,
        bootAttempts: 1, // Next boot becomes attempt #2 -> repeated crash detected
        startedAt: new Date().toISOString(),
      })
    );

    const serviceV110 = createUpdaterService({
      db,
      userDataPath: testDir,
      currentVersion: '1.1.0',
      autoUpdater: new MockAutoUpdater(),
      CancellationToken: MockCancellationToken,
    });

    const recoveryRes = await serviceV110.runStartupHealthCheck();
    assert.strictEqual(recoveryRes.status, 'recovered');
    assert.strictEqual(recoveryRes.recoveryStatus.recovered, true);

    // Confirm grades were restored intact
    const restoredGrade = await db.get('SELECT finalScore FROM grades WHERE studentId = ?', ['stu-1']);
    assert.strictEqual(restoredGrade.finalScore, 93);

    // Now test successful post-update boot verification & retention pruning (keep last 5)
    fs.writeFileSync(
      path.join(testDir, 'pending-update-verification.json'),
      JSON.stringify({
        id: 'upd-success-test',
        fromVersion: '1.0.0',
        toVersion: '1.1.0',
        channel: 'stable',
        policy: 'normal',
        fromSchemaVersion: 2,
        backupPath: latestBackup,
        bootAttempts: 0,
        startedAt: new Date().toISOString(),
      })
    );
    const okBoot = await serviceV110.runStartupHealthCheck();
    assert.strictEqual(okBoot.status, 'succeeded');
    assert.strictEqual(db.listPreUpdateBackups().length, 5, 'Exactly 5 pre-update backups retained after verified boot');

    // Verify DB location safety guard
    const loc = db.verifyDatabaseLocationSafe();
    assert.strictEqual(loc.safe, true);
  });

  await test('11. Offline-first resilience & persisted Security (7-day grace) / Critical update policies', async () => {
    const testDir = await resetCleanTestDb();
    await seedSchoolRecords();

    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();

    // Online check receives Security update published 2 days ago (5 days remaining)
    const mockUpdater = new MockAutoUpdater();
    mockUpdater.checkBehavior = async (u) => {
      u.emit('update-available', {
        version: '1.1.5',
        releaseDate: twoDaysAgo,
        releaseNotes: '<!-- SCHOOLGRADES_UPDATE_META: {"policy":"security","graceDays":7} -->\nتصحيح أمني عاجل',
        files: [{ sha512: 'A'.repeat(86) + '==', size: 2048 }],
      });
    };

    const serviceOnline = createUpdaterService({
      db,
      userDataPath: testDir,
      currentVersion: '1.0.0',
      autoUpdater: mockUpdater,
      CancellationToken: MockCancellationToken,
    });
    await serviceOnline.checkForUpdates({ manual: false });
    assert.strictEqual(serviceOnline.getState().policy, 'security');
    assert.strictEqual(serviceOnline.getState().mandatory, true);
    assert.strictEqual(serviceOnline.getState().graceExpired, false);
    assert.ok((serviceOnline.getState().remainingGraceDays || 0) >= 4);

    // Simulate restarting offline -> offline check fails network, app preserves known mandatory policy
    const mockOfflineUpdater = new MockAutoUpdater();
    mockOfflineUpdater.checkBehavior = async () => {
      throw new Error('ENOTFOUND github.com');
    };
    const serviceOffline = createUpdaterService({
      db,
      userDataPath: testDir,
      currentVersion: '1.0.0',
      autoUpdater: mockOfflineUpdater,
      CancellationToken: MockCancellationToken,
    });
    assert.strictEqual(serviceOffline.getState().isOfflineFallback, true);
    assert.strictEqual(serviceOffline.getState().policy, 'security');

    const offlineCheck = await serviceOffline.checkForUpdates({ manual: false });
    assert.strictEqual(offlineCheck.success, false);
    assert.strictEqual(serviceOffline.getState().status, 'connection_error');
    assert.strictEqual(serviceOffline.getState().statusLabelAr, 'فشل الاتصال');

    // Verify 7-day grace expiration calculation
    const expiredMeta = updateConfig.parseUpdatePolicyMetadata(
      '<!-- SCHOOLGRADES_UPDATE_META: {"policy":"security","graceDays":7} -->',
      eightDaysAgo
    );
    const expiredStatus = updateConfig.computeGraceStatus(expiredMeta);
    assert.strictEqual(expiredStatus.graceExpired, true);

    // Offline DB reads still work normally
    const studentCount = await db.get('SELECT count(*) as cnt FROM students');
    assert.strictEqual(studentCount.cnt, 1);
  });

  await db._closeDb();
  console.log('\n--------------------------------------------------');
  console.log(`📊 Updater & DB Safety Results: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log('--------------------------------------------------');
  if (failedCount > 0) {
    process.exit(1);
  }
}

runUpdaterSafetyTests().catch((err) => {
  console.error('Fatal test suite error:', err);
  process.exit(1);
});
