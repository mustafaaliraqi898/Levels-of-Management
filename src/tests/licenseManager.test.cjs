const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  createLicenseManager,
  getDeviceCode,
  getPublicKey,
  resolvePublicKeyPath,
  computeTpmDeviceCode,
  computeSmbiosDeviceCode,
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
  let integrityKey = null;
  return {
    read: () => value,
    write: (v) => { value = v; },
    getOrCreateIntegrityKey: () => {
      if (!integrityKey) integrityKey = crypto.randomBytes(32);
      return Buffer.from(integrityKey);
    },
    peek: () => value,
    replaceIntegrityKey: (nextKey = crypto.randomBytes(32)) => {
      integrityKey = Buffer.from(nextKey);
    },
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

  // Production mode must ignore injected keys and environment-based key replacement.
  {
    const previousPublicKey = process.env.LEVELS_LICENSE_PUBLIC_KEY;
    const previousPublicKeyPath = process.env.LEVELS_LICENSE_PUBLIC_KEY_PATH;
    try {
      process.env.LEVELS_LICENSE_PUBLIC_KEY = publicKeyPem;
      process.env.LEVELS_LICENSE_PUBLIC_KEY_PATH = path.join(os.tmpdir(), 'attacker-public-key.pem');
      const pinned = getPublicKey(publicKeyPem, {
        allowPublicKeyOverride: false,
        resourcesPath: testRoot,
        execPath: path.join(testRoot, 'SchoolGrades.exe'),
      });
      assert.notEqual(
        crypto.createPublicKey(pinned).export({ type: 'spki', format: 'der' }).toString('hex'),
        publicKey.export({ type: 'spki', format: 'der' }).toString('hex')
      );
      const attackerPayload = {
        version: 1,
        licenseId: crypto.randomUUID(),
        deviceCode: normalizedDevice,
        edition: 'perpetual',
        issuedAt: '2026-01-01T00:00:00.000Z',
      };
      const attackerSerial = signPayload(attackerPayload, privateKey).serial;
      assert.throws(
        () => parseLicenseCode(attackerSerial, {
          publicKey: publicKeyPem,
          allowPublicKeyOverride: false,
          deviceCode,
        }),
        /السيريال غير معتمد/
      );
    } finally {
      if (previousPublicKey === undefined) delete process.env.LEVELS_LICENSE_PUBLIC_KEY;
      else process.env.LEVELS_LICENSE_PUBLIC_KEY = previousPublicKey;
      if (previousPublicKeyPath === undefined) delete process.env.LEVELS_LICENSE_PUBLIC_KEY_PATH;
      else process.env.LEVELS_LICENSE_PUBLIC_KEY_PATH = previousPublicKeyPath;
    }
    console.log('  ✅ Production key pin rejects injected keys and environment overrides');
  }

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
  // Test: Packaged sessions verify once and reuse the in-memory license result
  // ---------------------------------------------------------------------------
  {
    const dir = path.join(testRoot, 't-session-license-cache');
    let identityReads = 0;
    const payload = {
      version: 2,
      licenseId: crypto.randomUUID(),
      deviceCode: normalizedDevice,
      licenseType: 'permanent',
      edition: 'permanent',
      issuedAt: '2026-06-01T12:00:00.000Z',
    };
    const { serial } = signPayload(payload, privateKey);
    const manager = createLicenseManager(dir, {
      publicKey: publicKeyPem,
      getDeviceCode: () => { identityReads += 1; return deviceCode; },
      anchorDirs: [],
      useWindowsRegistry: false,
      cacheStatus: true,
    });

    assert.equal(manager.getStatus().activated, false);
    assert.equal(identityReads, 1, 'startup verification reads device identity once');
    assert.throws(() => manager.assertActivated(), (err) => err.code === 'LICENSE_REQUIRED');
    assert.equal(identityReads, 1, 'IPC authorization reuses cached startup result');

    const activated = manager.activate(serial);
    assert.equal(activated.activated, true);
    assert.equal(identityReads, 3, 'activation reads identity once and refreshes the session result');
    assert.equal(manager.assertActivated().activated, true);
    assert.equal(identityReads, 3, 'authorized operations do not re-read device identity');
    console.log('  ✅ Session license cache: one startup verification, cached IPC guards, refresh after activation');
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
    const firstSavedRecord = JSON.parse(fs.readFileSync(path.join(dir, 'permanent-license.json'), 'utf8'));
    assert.equal(firstSavedRecord.hmacVersion, 2, 'new trial records must use the random protected integrity key');
    const firstLedger = Buffer.from(registryStore.peek(), 'base64url').toString('utf8');
    assert.equal(JSON.parse(firstLedger).hmacVersion, 2, 'new ledger records must use HMAC version 2');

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

    // Removing every independent ledger copy must fail closed, never reseed
    // a new trusted start date from the primary license file alone.
    const wipeDir = path.join(testRoot, 't6-all-anchors-removed');
    const wipeAnchor = path.join(testRoot, 't6-all-anchors-removed-anchor');
    let wipeNow = t0;
    const wipeRegistry = createMemoryRegistryStore();
    const wipeManager = createLicenseManager(wipeDir, {
      publicKey: publicKeyPem,
      getDeviceCode: () => deviceCode,
      now: () => wipeNow,
      anchorDirs: [wipeAnchor],
      registryStore: wipeRegistry,
    });
    wipeManager.activate(trialSerial);
    fs.rmSync(path.join(wipeDir, 'license-ledger.dat'), { force: true });
    fs.rmSync(path.join(wipeAnchor, '.sg-lic-anchor.dat'), { force: true });
    wipeRegistry.write(null);
    wipeNow = t0 + 2 * DAY_MS;
    const wipeManagerAfterRemoval = createLicenseManager(wipeDir, {
      publicKey: publicKeyPem,
      getDeviceCode: () => deviceCode,
      now: () => wipeNow,
      anchorDirs: [wipeAnchor],
      registryStore: wipeRegistry,
    });
    const missingAnchorStatus = wipeManagerAfterRemoval.getStatus();
    assert.equal(missingAnchorStatus.activated, false);
    assert.equal(missingAnchorStatus.errorCode, 'TRIAL_LEDGER_MISSING');
    console.log('  ✅ Missing all independent trial anchors fails closed');

    // Replacing the DPAPI-equivalent random key must invalidate every HMAC v2
    // record. The manager must fail closed and must not silently re-sign data.
    const keyRotationDir = path.join(testRoot, 't6-key-rotation');
    const keyRotationAnchor = path.join(testRoot, 't6-key-rotation-anchor');
    const keyRotationRegistry = createMemoryRegistryStore();
    const keyRotationManager = createLicenseManager(keyRotationDir, {
      publicKey: publicKeyPem,
      getDeviceCode: () => deviceCode,
      now: () => t0,
      anchorDirs: [keyRotationAnchor],
      registryStore: keyRotationRegistry,
    });
    keyRotationManager.activate(trialSerial);
    keyRotationRegistry.replaceIntegrityKey();
    const managerAfterKeyReplacement = createLicenseManager(keyRotationDir, {
      publicKey: publicKeyPem,
      getDeviceCode: () => deviceCode,
      now: () => t0 + DAY_MS,
      anchorDirs: [keyRotationAnchor],
      registryStore: keyRotationRegistry,
    });
    const replacedKeyStatus = managerAfterKeyReplacement.getStatus();
    assert.equal(replacedKeyStatus.activated, false);
    assert.equal(replacedKeyStatus.errorCode, 'TAMPERED_LICENSE_DATA');
    console.log('  ✅ Replaced integrity key invalidates old HMAC records (fail closed)');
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

  // ---------------------------------------------------------------------------
  // Test 16: Preserve exact Android ECDSA P-256 public key in resources & extraResources
  // ---------------------------------------------------------------------------
  {
    const expectedAndroidPublicKey = [
      '-----BEGIN PUBLIC KEY-----',
      'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEKM2/S/GcGWtJM02YDNdsBPphPXD1',
      'a6/c8GXrzMIpl98Sm2hHn+QPhihflMjV+HJ7BJ3Qf3+ZQqkmOM4cDzFYEg==',
      '-----END PUBLIC KEY-----',
    ].join('\n');

    const pemPath = path.join(__dirname, '..', '..', 'resources', 'license-public-key.pem');
    assert.equal(fs.existsSync(pemPath), true, 'resources/license-public-key.pem must exist');

    const fileKey = getPublicKey(null, { ignoreEnvPublicKey: true, resourcesPath: null, envPublicKeyPath: '' });
    assert.equal(fileKey.replace(/\r\n/g, '\n').trim(), expectedAndroidPublicKey);

    // The packaged production verifier must pin the same fixed key as the latest Android signer.
    const pinnedKey = getPublicKey(null, { allowPublicKeyOverride: false });
    assert.equal(pinnedKey.replace(/\r\n/g, '\n').trim(), expectedAndroidPublicKey);

    const keyObj = crypto.createPublicKey(fileKey);
    assert.equal(keyObj.asymmetricKeyType, 'ec');
    assert.equal(keyObj.asymmetricKeyDetails.namedCurve, 'prime256v1');
    const derFingerprint = crypto.createHash('sha256').update(keyObj.export({ type: 'spki', format: 'der' })).digest('hex');
    assert.equal(derFingerprint, '5f922eba210a97abc540b9bfb79acd1da3a008d982a4ab7df6cb7532243593b6');

    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'));
    const extraRes = pkg.build && Array.isArray(pkg.build.extraResources) ? pkg.build.extraResources : [];
    assert.equal(
      extraRes.some((item) => item && item.from === 'resources/license-public-key.pem' && item.to === 'license-public-key.pem'),
      true,
      'electron-builder extraResources must package resources/license-public-key.pem'
    );
    console.log('  ✅ 16. Authorized Android ECDSA P-256 public key preserved in resources & extraResources');
  }

  // ---------------------------------------------------------------------------
  // Test 17: Key path resolution in installed Windows app vs Electron dev vs execPath
  // ---------------------------------------------------------------------------
  {
    const packagedRoot = path.join(testRoot, 't17-packaged-win');
    const packagedResources = path.join(packagedRoot, 'resources');
    fs.mkdirSync(packagedResources, { recursive: true });
    const packagedPem = path.join(packagedResources, 'license-public-key.pem');
    fs.copyFileSync(path.join(__dirname, '..', '..', 'resources', 'license-public-key.pem'), packagedPem);

    // 1. Packaged Windows app (process.resourcesPath points to <installDir>/resources)
    assert.equal(
      resolvePublicKeyPath({ resourcesPath: packagedResources, envPublicKeyPath: '' }),
      packagedPem
    );

    // 2. Electron dev mode (process.resourcesPath lacks license-public-key.pem -> falls back to repo resources)
    const emptyElectronRes = path.join(testRoot, 't17-electron-dev-res');
    fs.mkdirSync(emptyElectronRes, { recursive: true });
    assert.equal(
      resolvePublicKeyPath({ resourcesPath: emptyElectronRes, envPublicKeyPath: '' }),
      path.join(__dirname, '..', '..', 'resources', 'license-public-key.pem')
    );

    // 3. ExecPath fallback (if resourcesPath was undefined on Windows, checks dirname(execPath)/resources)
    assert.equal(
      resolvePublicKeyPath({
        resourcesPath: null,
        execPath: path.join(packagedRoot, 'SchoolGrades.exe'),
        envPublicKeyPath: '',
      }),
      path.join(__dirname, '..', '..', 'resources', 'license-public-key.pem')
    );

    // Loaded key from packaged path matches Android key cleanly
    const loadedPackagedKey = getPublicKey(null, {
      resourcesPath: packagedResources,
      envPublicKeyPath: '',
      ignoreEnvPublicKey: true,
    });
    assert.equal(loadedPackagedKey.replace(/\r\n/g, '\n').trim(), fs.readFileSync(packagedPem, 'utf8').replace(/\r\n/g, '\n').trim());
    console.log('  ✅ 17. Public key path resolution verified for packaged Windows & dev modes');
  }

  // ---------------------------------------------------------------------------
  // Test 18: File-based SGP1 verification via packaged resourcesPath for old & new device codes
  // ---------------------------------------------------------------------------
  {
    const simResourcesDir = path.join(testRoot, 't18-sim-packaged-resources');
    const appDataDir = path.join(testRoot, 't18-user-data');
    fs.mkdirSync(simResourcesDir, { recursive: true });
    fs.writeFileSync(path.join(simResourcesDir, 'license-public-key.pem'), publicKeyPem, 'utf8');

    const ekSha256 = 'B1'.repeat(32);
    const smbiosUuid = '4C4C4544-004B-4E10-8032-B5C04F343833';
    const legacyTpmDevice = computeTpmDeviceCode(ekSha256, smbiosUuid);
    const newSmbiosDevice = computeSmbiosDeviceCode(smbiosUuid);

    // Old license issued by Android app using legacy TPM EK formula
    const oldSerial = signPayload({
      version: 1,
      licenseId: crypto.randomUUID(),
      deviceCode: normalizeDeviceCode(legacyTpmDevice),
      edition: 'perpetual',
      issuedAt: '2025-05-01T10:00:00.000Z',
    }, privateKey).serial;

    // New license issued by Android app using alternative SMBIOS UUID device code
    const newSerial = signPayload({
      version: 2,
      licenseId: crypto.randomUUID(),
      deviceCode: normalizeDeviceCode(newSmbiosDevice),
      licenseType: 'permanent',
      issuedAt: '2026-12-01T10:00:00.000Z',
    }, privateKey).serial;

    const standardUserWinOutput = JSON.stringify({
      Success: true,
      Mode: 'SMBIOS',
      EkHash: '',
      SmbiosUuid: smbiosUuid,
      TpmStatus: 'TPM_ACCESS_DENIED',
    });

    const tpmUserWinOutput = JSON.stringify({
      Success: true,
      Mode: 'TPM',
      EkHash: ekSha256,
      SmbiosUuid: smbiosUuid,
      TpmStatus: 'AVAILABLE',
    });

    // Preserve an already-activated legacy TPM license through its SMBIOS binding.
    // Fresh activations use SMBIOS-only codes; TPM is no longer queried.
    const legacyDir = path.join(appDataDir, 'legacy');
    fs.mkdirSync(legacyDir, { recursive: true });
    fs.writeFileSync(path.join(legacyDir, 'permanent-license.json'), JSON.stringify({
      version: 2,
      licenseCode: oldSerial,
      licenseType: 'permanent',
    }), 'utf8');
    const mgrTpm = createLicenseManager(legacyDir, {
      resourcesPath: simResourcesDir,
      envPublicKeyPath: '',
      ignoreEnvPublicKey: true,
      platform: 'win32',
      execPowerShell: () => standardUserWinOutput,
      anchorDirs: [],
      useWindowsRegistry: false,
    });
    assert.equal(mgrTpm.getStatus().activated, true);
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(legacyDir, 'permanent-license.json'), 'utf8')).boundSmbiosUuid,
      smbiosUuid,
      'Legacy saved license should be bound to the current SMBIOS UUID during migration'
    );

    // Verify new SMBIOS license via packaged resourcesPath PEM file on Standard User without Admin
    const mgrSmbios = createLicenseManager(path.join(appDataDir, 'smbios'), {
      resourcesPath: simResourcesDir,
      envPublicKeyPath: '',
      ignoreEnvPublicKey: true,
      platform: 'win32',
      execPowerShell: () => standardUserWinOutput,
      anchorDirs: [],
      useWindowsRegistry: false,
    });
    assert.equal(mgrSmbios.activate(newSerial).activated, true);
    assert.equal(mgrSmbios.getStatus().activated, true);
    console.log('  ✅ 18. Packaged resourcesPath PEM verification preserves saved legacy TPM licenses and accepts new SMBIOS SGP1 licenses');
  }

  // ---------------------------------------------------------------------------
  // Test 19: Strict rejection of invalid signatures against real Android public key (no bypass)
  // ---------------------------------------------------------------------------
  {
    const dir = path.join(testRoot, 't19-real-key-rejection');
    const smbiosUuid = '4C4C4544-004B-4E10-8032-B5C04F343833';
    const currentDevice = getDeviceCode({ smbiosUuid });

    const forgedPayload = {
      version: 2,
      licenseId: crypto.randomUUID(),
      deviceCode: normalizeDeviceCode(currentDevice),
      licenseType: 'permanent',
      issuedAt: '2026-12-08T08:00:00.000Z',
    };
    const { serial: wrongKeySerial, encodedPayload } = signPayload(forgedPayload, otherPrivateKey);

    // Must reject serial signed by any private key other than the Android Keystore private key
    assert.throws(
      () => parseLicenseCode(wrongKeySerial, {
        deviceCode: currentDevice,
        envPublicKeyPath: '',
        ignoreEnvPublicKey: true,
        resourcesPath: null,
      }),
      /السيريال غير معتمد/
    );

    // Must reject tampered signature or unsigned payload
    assert.throws(
      () => parseLicenseCode(`SGP1.${encodedPayload}.AAAA`, {
        deviceCode: currentDevice,
        envPublicKeyPath: '',
        ignoreEnvPublicKey: true,
        resourcesPath: null,
      }),
      /السيريال غير معتمد/
    );

    // Even if written directly to permanent-license.json on disk, getStatus & assertActivated must reject it
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'permanent-license.json'), JSON.stringify({
      version: 2,
      licenseCode: wrongKeySerial,
      licenseId: forgedPayload.licenseId,
      licenseType: 'permanent',
    }), 'utf8');

    const mgrRealKey = createLicenseManager(dir, {
      getDeviceCode: () => currentDevice,
      envPublicKeyPath: '',
      ignoreEnvPublicKey: true,
      resourcesPath: null,
      anchorDirs: [],
      useWindowsRegistry: false,
    });
    const st = mgrRealKey.getStatus();
    assert.equal(st.activated, false);
    assert.throws(() => mgrRealKey.assertActivated());
    console.log('  ✅ 19. Invalid/forged signatures strictly rejected by real Android public key with zero bypass');
  }

  fs.rmSync(testRoot, { recursive: true, force: true });
  console.log('ECDSA SGP1 permanent & trial license tests passed.');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
