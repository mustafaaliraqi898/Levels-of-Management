const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  createLicenseManager,
  normalizeDeviceCode,
  parseLicenseCode,
  DAY_MS,
} = require('../../electron/license-manager.cjs');
const db = require('../../electron/database.cjs');
const sessionManager = require('../../electron/session-manager.cjs');
const { registerIpcHandlers } = require('../../electron/ipc-handlers.cjs');

function signPayload(payload, privateKey) {
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto.sign('sha256', Buffer.from(encodedPayload, 'utf8'), privateKey).toString('base64url');
  return {
    serial: 'SGP1.' + encodedPayload + '.' + signature,
    encodedPayload,
    signature,
  };
}

function createMemoryRegistryStore() {
  let value = null;
  return {
    read: () => value,
    write: (v) => { value = v; },
    peek: () => value,
  };
}

async function run() {
  const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'levels-license-suite-'));
  const deviceCode = 'A1B2-C3D4-E5F6-0708-1122-3344-5566-7788';
  const normalizedDevice = normalizeDeviceCode(deviceCode);
  assert.equal(normalizedDevice, 'A1B2C3D4E5F607081122334455667788');
  assert.throws(() => normalizeDeviceCode('not-a-device-code'), /رمز الجهاز/);

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
  const { privateKey: otherPrivateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });

  // ---------------------------------------------------------------------------
  // Test 1: Old permanent serial format & legacy saved file compatibility
  // ---------------------------------------------------------------------------
  {
    const legacyDir = path.join(testRoot, 't1-legacy-perm');
    const legacyPayload = {
      version: 1,
      licenseId: crypto.randomUUID(),
      deviceCode: normalizedDevice,
      edition: 'perpetual',
      issuedAt: '2025-01-10T09:00:00.000Z',
    };
    const { serial: legacySerial } = signPayload(legacyPayload, privateKey);
    const parsed = parseLicenseCode(legacySerial, { publicKey: publicKeyPem, deviceCode });
    assert.equal(parsed.licenseId, legacyPayload.licenseId);
    assert.equal(parsed.edition, 'perpetual');
    assert.equal(parsed.licenseType, 'permanent');

    // Simulate pre-upgrade permanent-license.json ({ licenseCode } only, no HMAC)
    fs.mkdirSync(legacyDir, { recursive: true });
    fs.writeFileSync(path.join(legacyDir, 'permanent-license.json'), JSON.stringify({ licenseCode: legacySerial }), 'utf8');

    const manager = createLicenseManager(legacyDir, {
      publicKey: publicKeyPem,
      getDeviceCode: () => deviceCode,
      anchorDirs: [],
      useWindowsRegistry: false,
    });
    const status = manager.getStatus();
    assert.equal(status.activated, true);
    assert.equal(status.licenseType, 'permanent');
    assert.equal(status.edition, 'perpetual');
    assert.equal(status.expiresAt, null);
    assert.equal(manager.assertActivated().activated, true);
    console.log('  ✅ 1. Old permanent serial & legacy file format activated seamlessly');
  }

  // ---------------------------------------------------------------------------
  // Test 2: New permanent serial format (`licenseType: 'permanent'`)
  // ---------------------------------------------------------------------------
  {
    const dir = path.join(testRoot, 't2-new-perm');
    const newPermPayload = {
      version: 2,
      licenseId: crypto.randomUUID(),
      deviceCode: normalizedDevice,
      licenseType: 'permanent',
      edition: 'permanent',
      issuedAt: '2026-06-01T12:00:00.000Z',
    };
    const { serial } = signPayload(newPermPayload, privateKey);
    const manager = createLicenseManager(dir, {
      publicKey: publicKeyPem,
      getDeviceCode: () => deviceCode,
      anchorDirs: [],
      useWindowsRegistry: false,
    });
    assert.equal(manager.getStatus().activated, false);
    assert.throws(() => manager.assertActivated(), (err) => err.code === 'LICENSE_REQUIRED');

    const activated = manager.activate(serial);
    assert.equal(activated.activated, true);
    assert.equal(activated.licenseType, 'permanent');
    assert.equal(activated.edition, 'perpetual');
    assert.equal(activated.expiresAt, null);
    assert.equal(activated.licenseId, newPermPayload.licenseId);
    console.log('  ✅ 2. New permanent serial activated cleanly');
  }

  // ---------------------------------------------------------------------------
  // Tests 3, 4, 5, 10, 11: Valid trial, start on first activation, restart persistence,
  // accurate remaining days, and trial expiration detection
  // ---------------------------------------------------------------------------
  {
    const dir = path.join(testRoot, 't3-trial-lifecycle');
    const anchorDir = path.join(testRoot, 't3-anchor');
    const registryStore = createMemoryRegistryStore();

    // Serial issued 30 days BEFORE first activation -> trial MUST count from activation, not issuedAt!
    const issuedMs = Date.UTC(2026, 0, 1, 8, 0, 0);
    const firstActivationMs = Date.UTC(2026, 1, 1, 10, 0, 0);
    let currentNowMs = firstActivationMs;

    const trialPayload = {
      version: 1,
      licenseId: crypto.randomUUID(),
      deviceCode: normalizedDevice,
      edition: 'trial',
      licenseType: 'trial',
      durationDays: 14,
      trialDays: 14,
      issuedAt: new Date(issuedMs).toISOString(),
    };
    const { serial: trialSerial } = signPayload(trialPayload, privateKey);

    const manager1 = createLicenseManager(dir, {
      publicKey: publicKeyPem,
      getDeviceCode: () => deviceCode,
      now: () => currentNowMs,
      anchorDirs: [anchorDir],
      registryStore,
    });

    const st0 = manager1.activate(trialSerial);
    assert.equal(st0.activated, true);
    assert.equal(st0.licenseType, 'trial');
    assert.equal(st0.edition, 'trial');
    assert.equal(st0.durationDays, 14);
    assert.equal(st0.remainingDays, 14);
    assert.equal(st0.expired, false);
    assert.equal(st0.trialStartedAt, new Date(firstActivationMs).toISOString());
    assert.equal(st0.expiresAt, new Date(firstActivationMs + 14 * DAY_MS).toISOString());

    // Restart 5 days later -> trialStartedAt stays identical, remainingDays = 9
    currentNowMs = firstActivationMs + 5 * DAY_MS;
    const manager2 = createLicenseManager(dir, {
      publicKey: publicKeyPem,
      getDeviceCode: () => deviceCode,
      now: () => currentNowMs,
      anchorDirs: [anchorDir],
      registryStore,
    });
    const stDay5 = manager2.getStatus();
    assert.equal(stDay5.activated, true);
    assert.equal(stDay5.trialStartedAt, new Date(firstActivationMs).toISOString());
    assert.equal(stDay5.remainingDays, 9);

    // 13 days + 23 hours later -> still 1 day remaining (ceil of 1h)
    currentNowMs = firstActivationMs + 13 * DAY_MS + 23 * 60 * 60 * 1000;
    const stLastHour = manager2.getStatus();
    assert.equal(stLastHour.activated, true);
    assert.equal(stLastHour.remainingDays, 1);
    assert.equal(stLastHour.expired, false);

    // Exactly at 14 days -> expired
    currentNowMs = firstActivationMs + 14 * DAY_MS;
    const stExpired = manager2.getStatus();
    assert.equal(stExpired.activated, false);
    assert.equal(stExpired.expired, true);
    assert.equal(stExpired.remainingDays, 0);
    assert.equal(stExpired.errorCode, 'TRIAL_EXPIRED');
    assert.throws(() => manager2.assertActivated(), (err) => err.code === 'TRIAL_EXPIRED');
    console.log('  ✅ 3, 4, 5, 10, 11. Trial activation, start pinning, restart persistence, remaining days & expiration verified');
  }

  // ---------------------------------------------------------------------------
  // Tests 6 & 13: Reinstall / deleting userData files & deleting permanent-license.json
  // preserves original trial start date and cannot restart or reset trial
  // ---------------------------------------------------------------------------
  {
    const dir = path.join(testRoot, 't6-reinstall');
    const externalAnchorDir = path.join(testRoot, 't6-external-anchor');
    const registryStore = createMemoryRegistryStore();
    const t0 = Date.UTC(2026, 2, 1, 9, 0, 0);
    let nowMs = t0;

    const trialPayload = {
      version: 1,
      licenseId: crypto.randomUUID(),
      deviceCode: normalizedDevice,
      licenseType: 'trial',
      durationDays: 10,
      issuedAt: new Date(t0 - DAY_MS).toISOString(),
    };
    const { serial: trialSerial } = signPayload(trialPayload, privateKey);

    const mgr1 = createLicenseManager(dir, {
      publicKey: publicKeyPem,
      getDeviceCode: () => deviceCode,
      now: () => nowMs,
      anchorDirs: [externalAnchorDir],
      registryStore,
    });
    mgr1.activate(trialSerial);

    // Advance 6 days
    nowMs = t0 + 6 * DAY_MS;
    assert.equal(mgr1.getStatus().remainingDays, 4);

    // Delete ONLY permanent-license.json (normal activation file deletion attack)
    fs.rmSync(path.join(dir, 'permanent-license.json'), { force: true });
    assert.equal(mgr1.getStatus().activated, false);

    // Re-enter the same trial serial -> must keep original t0, remainingDays = 4 (NOT 10!)
    const afterReenter = mgr1.activate(trialSerial);
    assert.equal(afterReenter.activated, true);
    assert.equal(afterReenter.trialStartedAt, new Date(t0).toISOString());
    assert.equal(afterReenter.remainingDays, 4);

    // Wipe ENTIRE userData folder (simulating uninstall + reinstall while Registry/External anchor survives)
    fs.rmSync(dir, { recursive: true, force: true });
    nowMs = t0 + 11 * DAY_MS; // Now past 10-day limit
    const mgrReinstalled = createLicenseManager(dir, {
      publicKey: publicKeyPem,
      getDeviceCode: () => deviceCode,
      now: () => nowMs,
      anchorDirs: [externalAnchorDir],
      registryStore,
    });
    const afterReinstallActivate = mgrReinstalled.activate(trialSerial);
    assert.equal(afterReinstallActivate.activated, false);
    assert.equal(afterReinstallActivate.expired, true);
    assert.equal(afterReinstallActivate.trialStartedAt, new Date(t0).toISOString());
    assert.equal(afterReinstallActivate.remainingDays, 0);
    console.log('  ✅ 6 & 13. Deleting normal activation file or reinstalling cannot reset trial start date');
  }

  // ---------------------------------------------------------------------------
  // Tests 7, 8, 9: Reject bad signature, tampered duration, unknown type, wrong device
  // ---------------------------------------------------------------------------
  {
    const trialPayload = {
      version: 1,
      licenseId: crypto.randomUUID(),
      deviceCode: normalizedDevice,
      licenseType: 'trial',
      durationDays: 7,
      issuedAt: '2026-04-01T00:00:00.000Z',
    };
    const { serial, encodedPayload } = signPayload(trialPayload, privateKey);

    // 7. Invalid signature (signed with wrong private key)
    const { serial: wrongSigSerial } = signPayload(trialPayload, otherPrivateKey);
    assert.throws(() => parseLicenseCode(wrongSigSerial, { publicKey: publicKeyPem, deviceCode }), /التلاعب/);

    // 8. Tampered duration after signing (7 -> 365)
    const tamperedDurationPayload = Buffer.from(JSON.stringify({ ...trialPayload, durationDays: 365 }), 'utf8').toString('base64url');
    const tamperedSerial = serial.replace(encodedPayload, tamperedDurationPayload);
    assert.throws(() => parseLicenseCode(tamperedSerial, { publicKey: publicKeyPem, deviceCode }), /التلاعب/);

    // Invalid/unknown type must NEVER fall back to permanent
    const { serial: unknownTypeSerial } = signPayload({
      version: 1,
      licenseId: crypto.randomUUID(),
      deviceCode: normalizedDevice,
      edition: 'enterprise_free',
      issuedAt: '2026-04-01T00:00:00.000Z',
    }, privateKey);
    assert.throws(() => parseLicenseCode(unknownTypeSerial, { publicKey: publicKeyPem, deviceCode }), /غير معروف/);

    // Invalid trial durations (0, -5, 1.5, 99999)
    for (const badDays of [0, -5, 1.5, 99999, '14']) {
      const { serial: badDurSerial } = signPayload({
        ...trialPayload,
        durationDays: badDays,
      }, privateKey);
      assert.throws(() => parseLicenseCode(badDurSerial, { publicKey: publicKeyPem, deviceCode }), /غير صالحة/);
    }

    // 9. Wrong device
    assert.throws(() => parseLicenseCode(serial, {
      publicKey: publicKeyPem,
      deviceCode: 'FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF',
    }), /جهاز آخر/);

    // Local file tampering: editing trialStartedAtMs inside permanent-license.json
    const tamperDir = path.join(testRoot, 't8-local-tamper');
    const anchorDir = path.join(testRoot, 't8-anchor');
    const nowMs = Date.UTC(2026, 3, 1, 10, 0, 0);
    const mgr = createLicenseManager(tamperDir, {
      publicKey: publicKeyPem,
      getDeviceCode: () => deviceCode,
      now: () => nowMs,
      anchorDirs: [anchorDir],
      useWindowsRegistry: false,
    });
    mgr.activate(serial);
    const savedPath = path.join(tamperDir, 'permanent-license.json');
    const savedObj = JSON.parse(fs.readFileSync(savedPath, 'utf8'));
    savedObj.trialStartedAtMs += 5 * DAY_MS;
    savedObj.expiresAtMs += 5 * DAY_MS;
    fs.writeFileSync(savedPath, JSON.stringify(savedObj), 'utf8');
    const tamperedStatus = mgr.getStatus();
    assert.equal(tamperedStatus.activated, false);
    assert.equal(tamperedStatus.errorCode, 'TAMPERED_LICENSE_DATA');
    console.log('  ✅ 7, 8, 9. Bad signature, tampered duration/type/local file, and wrong device rejected');
  }

  // ---------------------------------------------------------------------------
  // Test 12: Clock rollback detection & logging
  // ---------------------------------------------------------------------------
  {
    const dir = path.join(testRoot, 't12-clock');
    const anchorDir = path.join(testRoot, 't12-anchor');
    const registryStore = createMemoryRegistryStore();
    const events = [];
    const t0 = Date.UTC(2026, 4, 1, 12, 0, 0);
    let nowMs = t0;

    const trialPayload = {
      version: 1,
      licenseId: crypto.randomUUID(),
      deviceCode: normalizedDevice,
      licenseType: 'trial',
      durationDays: 7,
      issuedAt: new Date(t0).toISOString(),
    };
    const { serial } = signPayload(trialPayload, privateKey);

    const mgr = createLicenseManager(dir, {
      publicKey: publicKeyPem,
      getDeviceCode: () => deviceCode,
      now: () => nowMs,
      anchorDirs: [anchorDir],
      registryStore,
      onSecurityEvent: (evt) => events.push(evt),
    });
    mgr.activate(serial);

    // Move forward to Day 5
    nowMs = t0 + 5 * DAY_MS;
    const stDay5 = mgr.getStatus();
    assert.equal(stDay5.activated, true);
    assert.equal(stDay5.remainingDays, 2);

    // Roll clock back to Day 1 -> MUST detect clock tampering, refuse bypass, keep remainingDays <= 2
    nowMs = t0 + 1 * DAY_MS;
    const stRollback = mgr.getStatus();
    assert.equal(stRollback.activated, false);
    assert.equal(stRollback.clockTampered, true);
    assert.equal(stRollback.errorCode, 'CLOCK_TAMPERED');
    assert.equal(stRollback.remainingDays, 2);
    assert.equal(stRollback.trialStartedAt, new Date(t0).toISOString());
    assert.ok(events.some((e) => e.eventType === 'CLOCK_ROLLBACK_DETECTED'));
    assert.throws(() => mgr.assertActivated(), (err) => err.code === 'CLOCK_TAMPERED');

    // Restore real clock to Day 8 (past expiry), then try rolling back to Day 2 -> MUST stay expired!
    nowMs = t0 + 8 * DAY_MS;
    assert.equal(mgr.getStatus().expired, true);
    nowMs = t0 + 2 * DAY_MS;
    const stExpiredAfterRollback = mgr.getStatus();
    assert.equal(stExpiredAfterRollback.activated, false);
    assert.equal(stExpiredAfterRollback.expired, true);
    assert.equal(stExpiredAfterRollback.clockTampered, true);
    assert.equal(stExpiredAfterRollback.remainingDays, 0);
    console.log('  ✅ 12. Clock rollback detected, logged, and prevented from extending or un-expiring trial');
  }

  // ---------------------------------------------------------------------------
  // Tests 14 & 15: School SQLite DB & student grades preserved on expiry +
  // IPC gating blocks protected ops + upgrading to permanent works seamlessly
  // ---------------------------------------------------------------------------
  {
    await db._closeDb();
    const testDataDir = path.join(process.cwd(), '.test-data');
    fs.rmSync(testDataDir, { recursive: true, force: true });
    fs.mkdirSync(testDataDir, { recursive: true });
    db._reopenDb();
    await db.initDb();

    await db.upsertYear({ id: 'yr-lic-1', name: '2026-2027', isCurrent: true });
    await db.upsertClass({ id: 'cls-lic-1', name: 'الأول المتوسط', stage: 'intermediate', classType: 'non_final', order: 1 });
    await db.upsertSection({ id: 'sec-lic-1', classId: 'cls-lic-1', name: 'أ' });
    await db.upsertSubject({ id: 'sub-lic-1', classId: 'cls-lic-1', name: 'الرياضيات', maxScore: 100, passScore: 50, order: 1 });
    await db.upsertStudent({
      id: 'stu-lic-1',
      academicYearId: 'yr-lic-1',
      classId: 'cls-lic-1',
      sectionId: 'sec-lic-1',
      name: 'أحمد كريم علي',
      registrationNumber: '1001',
      status: 'regular',
    });
    await db.upsertGrade({
      id: 'grd-lic-1',
      academicYearId: 'yr-lic-1',
      classId: 'cls-lic-1',
      sectionId: 'sec-lic-1',
      subjectId: 'sub-lic-1',
      studentId: 'stu-lic-1',
      term1Score: 88,
      midtermScore: 91,
      term2Score: 90,
      lastUpdated: new Date().toISOString(),
    });

    const dir = path.join(testRoot, 't14-db-ipc');
    const t0 = Date.UTC(2026, 5, 1, 8, 0, 0);
    let nowMs = t0;

    const trialPayload = {
      version: 1,
      licenseId: crypto.randomUUID(),
      deviceCode: normalizedDevice,
      licenseType: 'trial',
      durationDays: 3,
      issuedAt: new Date(t0).toISOString(),
    };
    const { serial: trialSerial } = signPayload(trialPayload, privateKey);

    const permPayload = {
      version: 1,
      licenseId: crypto.randomUUID(),
      deviceCode: normalizedDevice,
      edition: 'perpetual',
      issuedAt: new Date(t0).toISOString(),
    };
    const { serial: permSerial } = signPayload(permPayload, privateKey);

    const mgr = createLicenseManager(dir, {
      publicKey: publicKeyPem,
      getDeviceCode: () => deviceCode,
      now: () => nowMs,
      anchorDirs: [],
      useWindowsRegistry: false,
    });
    mgr.activate(trialSerial);

    // Wire real IPC handlers with an authenticated admin session
    const handlers = new Map();
    const mockIpcMain = {
      handle: (channel, fn) => handlers.set(channel, fn),
    };
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    try {
      sessionManager.activeSessions.clear();
      sessionManager.createSession(901, { id: 'admin-1', username: 'admin', role: 'admin' });
      const adminEvent = { sender: { id: 901 }, senderFrame: { url: 'http://localhost:3000/' } };

      registerIpcHandlers(mockIpcMain, {
        validateSender: sessionManager.validateSender,
        requireAuth: sessionManager.requireAuth,
        requireAdminRole: sessionManager.requireAdminRole,
        db,
        sessionManager,
        licenseManager: mgr,
      });

      // Active trial allows protected IPC
      const loadedBefore = await handlers.get('db:loadAll')(adminEvent);
      assert.equal(loadedBefore.students.some((s) => s.id === 'stu-lic-1'), true);

      // Expire the trial
      nowMs = t0 + 4 * DAY_MS;

      // Protected IPC is now blocked
      assert.throws(() => handlers.get('db:loadAll')(adminEvent), (err) => err.code === 'TRIAL_EXPIRED');
      assert.throws(() => handlers.get('db:upsertStudent')(adminEvent, { id: 'x' }), (err) => err.code === 'TRIAL_EXPIRED');

      // SQLite database & student record + grades remain 100% intact on disk!
      const directAll = await db.loadAll();
      assert.equal(directAll.students.some((s) => s.id === 'stu-lic-1' && s.name === 'أحمد كريم علي'), true);
      assert.equal(directAll.grades.some((g) => g.id === 'grd-lic-1' && g.midtermScore === 91), true);

      // Activate permanent license via IPC while trial was expired -> everything unlocks immediately
      const activateRes = await handlers.get('license:activate')(adminEvent, permSerial);
      assert.equal(activateRes.activated, true);
      assert.equal(activateRes.licenseType, 'permanent');
      assert.equal(activateRes.expiresAt, null);

      // Even if clock rolls back now, permanent license continues unaffected!
      nowMs = t0 - 30 * DAY_MS;
      const permStatusAfterClockMove = mgr.getStatus();
      assert.equal(permStatusAfterClockMove.activated, true);
      assert.equal(permStatusAfterClockMove.licenseType, 'permanent');

      const loadedAfter = await handlers.get('db:loadAll')(adminEvent);
      assert.equal(loadedAfter.students.some((s) => s.id === 'stu-lic-1' && s.name === 'أحمد كريم علي'), true);
      assert.equal(loadedAfter.grades.some((g) => g.id === 'grd-lic-1' && g.midtermScore === 91), true);
    } finally {
      process.env.NODE_ENV = prevEnv;
      sessionManager.activeSessions.clear();
      await db._closeDb();
      fs.rmSync(testDataDir, { recursive: true, force: true });
    }
    console.log('  ✅ 14 & 15. Student DB preserved on expiry, IPC gated, and permanent license unaffected');
  }

  fs.rmSync(testRoot, { recursive: true, force: true });
  console.log('ECDSA SGP1 permanent & trial license tests passed.');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
