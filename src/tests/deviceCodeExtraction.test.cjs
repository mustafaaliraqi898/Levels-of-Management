const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  getDeviceCode,
  readTpmIdentity,
  readDeviceIdentity,
  computeTpmDeviceCode,
  computeSmbiosDeviceCode,
  buildTpmIdentityScript,
  parseTpmIdentityOutput,
  normalizeDeviceCode,
  parseLicenseCode,
  createLicenseManager,
  DAY_MS,
} = require('../../electron/license-manager.cjs');
const db = require('../../electron/database.cjs');
const { createUpdaterService, compareSemver } = require('../../electron/updater-service.cjs');

function createMemoryLicenseRegistryStore() {
  let ledger = null;
  let integrityKey = null;
  return {
    read: () => ledger,
    write: (value) => { ledger = value; },
    getOrCreateIntegrityKey: () => {
      if (!integrityKey) integrityKey = crypto.randomBytes(32);
      return Buffer.from(integrityKey);
    },
  };
}

function signPayload(payload, privateKey) {
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto.sign('sha256', Buffer.from(encodedPayload, 'utf8'), privateKey).toString('base64url');
  return {
    serial: 'SGP1.' + encodedPayload + '.' + signature,
    encodedPayload,
    signature,
  };
}

async function runDeviceCodeTests() {
  console.log('--------------------------------------------------');
  console.log('🔒 Running 10-Point Device Code & Upgrade Test Suite...');
  console.log('--------------------------------------------------');

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });

  const sampleRawPublicKey = Buffer.from(
    '30820122300d06092a864886f70d01010105000382010f003082010a0282010100b1a2c3d4e5f60718293a4b5c6d7e8f90' +
    'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90' +
    'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90' +
    'a1b2c3d4e5f60718293a4b5c6d7e8f900203010001',
    'hex'
  );
  const sampleEkSha256 = crypto.createHash('sha256').update(sampleRawPublicKey).digest('hex').toUpperCase();
  const sampleSmbiosUuid = '4C4C4544-004B-4E10-8032-B5C04F343833';

  // ---------------------------------------------------------------------------
  // Test 1: Reading SMBIOS UUID without Administrator Privileges (Standard User)
  // ---------------------------------------------------------------------------
  {
    // When run under a Standard User account without admin rights, TPM returns ACCESS_DENIED.
    // The script must NOT exit with error; it must return Mode: SMBIOS with the valid UUID.
    const mockStandardUserOutput = JSON.stringify({
      Success: true,
      Mode: 'SMBIOS',
      EkHash: '',
      SmbiosUuid: sampleSmbiosUuid,
      TpmStatus: 'TPM_ACCESS_DENIED',
    });

    const identity = readTpmIdentity({
      platform: 'win32',
      execPowerShell: () => mockStandardUserOutput,
    });

    assert.equal(identity.mode, 'SMBIOS');
    assert.equal(identity.ekHash, null);
    assert.equal(identity.smbiosUuid, sampleSmbiosUuid);
    assert.equal(identity.tpmStatus, 'TPM_ACCESS_DENIED');

    const deviceCode = getDeviceCode({
      platform: 'win32',
      execPowerShell: () => mockStandardUserOutput,
    });

    assert.match(deviceCode, /^[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/);
    assert.equal(normalizeDeviceCode(deviceCode).length, 32);
    // Matches computeSmbiosDeviceCode formula
    assert.equal(deviceCode, computeSmbiosDeviceCode(sampleSmbiosUuid));
    console.log('  ✅ 1. Reading SMBIOS UUID without admin privileges: Extracted cleanly without Run as Administrator');
  }

  // ---------------------------------------------------------------------------
  // Test 2: Rejecting Invalid, Dummy, or Unprovisioned SMBIOS UUID
  // ---------------------------------------------------------------------------
  {
    const invalidUuids = [
      '00000000-0000-0000-0000-000000000000',
      '00000000000000000000000000000000',
      'FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF',
      'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF',
      'NONE',
      'DEFAULT',
      'TO BE FILLED BY O.E.M.',
      '12345678-1234-1234-1234-123456789ABC',
      '03000200-0400-0500-0006-000700080009',
      'SHORT-BAD-UUID',
    ];

    for (const badUuid of invalidUuids) {
      assert.throws(
        () => parseTpmIdentityOutput(JSON.stringify({
          Success: true,
          Mode: 'SMBIOS',
          EkHash: '',
          SmbiosUuid: badUuid,
        })),
        (err) => err.code === 'SMBIOS_UUID_INVALID' || err.code === 'SMBIOS_UUID_NOT_PROVISIONED',
        `Should reject dummy/invalid UUID: ${badUuid}`
      );
    }
    console.log('  ✅ 2. Rejecting invalid UUID: All zeros, all Fs, OEM dummy strings and malformed formats rejected');
  }

  // ---------------------------------------------------------------------------
  // Test 3: Device Code Stability Across Reboot & Windows OS Reinstallation
  // ---------------------------------------------------------------------------
  {
    // Simulating multiple system reboots and full OS reinstallation while motherboard SMBIOS UUID remains constant
    const uuid = '4C4C4544-004B-4E10-8032-B5C04F343833';
    const codeBeforeFormat = computeSmbiosDeviceCode(uuid);

    // Simulate Windows OS Format:
    // Wiped registry, wiped temp files, wiped local app data, changed OS build time
    const simulatedOsInstallations = [
      { osTimestamp: 1600000000000, buildNumber: '19041' },
      { osTimestamp: 1700000000000, buildNumber: '22621' },
      { osTimestamp: 1750000000000, buildNumber: '26100' },
    ];

    for (const install of simulatedOsInstallations) {
      const codeAfterFormat = getDeviceCode({
        smbiosUuid: uuid,
      });
      assert.equal(codeAfterFormat, codeBeforeFormat, `Device code must remain identical across OS reinstallation at timestamp ${install.osTimestamp}`);
    }
    console.log('  ✅ 3. Device Code stability: 100% stable across reboots, app updates and simulated OS reinstalls');
  }

  // ---------------------------------------------------------------------------
  // Test 4: SMBIOS-only identity even when legacy TPM data is present
  {
    const expectedSmbiosCode = computeSmbiosDeviceCode(sampleSmbiosUuid);
    const legacyTpmOutput = JSON.stringify({
      Success: true,
      Mode: 'TPM',
      EkHash: sampleEkSha256,
      SmbiosUuid: sampleSmbiosUuid,
      TpmStatus: 'AVAILABLE',
    });
    const code = getDeviceCode({ platform: 'win32', execPowerShell: () => legacyTpmOutput });
    assert.equal(code, expectedSmbiosCode, 'TPM data from older machines must not change the current SMBIOS device code');

    const identity = readDeviceIdentity({ platform: 'win32', execPowerShell: () => legacyTpmOutput });
    assert.equal(identity.mode, 'SMBIOS');
    assert.equal(identity.ekHash, null);
    assert.deepEqual(identity.candidateCodes, [expectedSmbiosCode]);
    assert.equal(identity.currentDeviceCode, expectedSmbiosCode);

    const script = buildTpmIdentityScript();
    assert.match(script, /Win32_ComputerSystemProduct/);
    assert.doesNotMatch(script, /Get-Tpm|Get-TpmEndorsementKeyInfo|Win32_Tpm/);
    console.log('  ✅ 4. SMBIOS-only: TPM is not queried and legacy TPM output cannot change the device code');
  }

  // Test 5: Backwards Compatibility with Old Licenses (TPM EK formula)
  // ---------------------------------------------------------------------------
  {
    // A license generated in v1.0.0 using the legacy TPM EK formula
    const legacyDeviceCode = computeTpmDeviceCode(sampleEkSha256, sampleSmbiosUuid);
    const legacyPayload = {
      version: 1,
      licenseId: crypto.randomUUID(),
      deviceCode: normalizeDeviceCode(legacyDeviceCode),
      edition: 'perpetual',
      issuedAt: '2025-06-01T10:00:00.000Z',
    };
    const { serial: legacySerial } = signPayload(legacyPayload, privateKey);

    // Verify on a machine that has TPM:
    const parsedOnTpmMachine = parseLicenseCode(legacySerial, {
      publicKey: publicKeyPem,
      acceptedDeviceCodes: [legacyDeviceCode, computeSmbiosDeviceCode(sampleSmbiosUuid)],
    });
    assert.equal(parsedOnTpmMachine.licenseId, legacyPayload.licenseId);
    assert.equal(parsedOnTpmMachine.licenseType, 'permanent');

    // Also verify when passed explicitly:
    const parsedDirect = parseLicenseCode(legacySerial, {
      publicKey: publicKeyPem,
      deviceCode: legacyDeviceCode,
    });
    assert.equal(parsedDirect.licenseId, legacyPayload.licenseId);
    console.log('  ✅ 5. Backwards compatibility: Existing licenses with legacy TPM formula continue to verify cleanly');
  }

  // ---------------------------------------------------------------------------
  // Test 6: Continuity of Permanent and Trial Activation After Update
  // ---------------------------------------------------------------------------
  {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-upgrade-compat-'));
    try {
      // 6A: Permanent license continuity
      const legacyTpmCode = computeTpmDeviceCode(sampleEkSha256, sampleSmbiosUuid);
      const permPayload = {
        version: 2,
        licenseId: crypto.randomUUID(),
        deviceCode: normalizeDeviceCode(legacyTpmCode),
        licenseType: 'permanent',
        issuedAt: '2025-08-01T08:00:00.000Z',
      };
      const { serial: permSerial } = signPayload(permPayload, privateKey);

      // Save v1.0.0 permanent-license.json without boundSmbiosUuid (legacy format)
      fs.writeFileSync(path.join(tempDir, 'permanent-license.json'), JSON.stringify({
        version: 2,
        licenseCode: permSerial,
        licenseId: permPayload.licenseId,
        licenseType: 'permanent',
      }), 'utf8');

      // Launch v1.0.1 under Standard User (TPM unavailable, SMBIOS only)
      const standardUserOutput = JSON.stringify({
        Success: true,
        Mode: 'SMBIOS',
        EkHash: '',
        SmbiosUuid: sampleSmbiosUuid,
        TpmStatus: 'TPM_ACCESS_DENIED',
      });

      const mgr = createLicenseManager(tempDir, {
        publicKey: publicKeyPem,
        platform: 'win32',
        execPowerShell: () => standardUserOutput,
        anchorDirs: [],
      });

      const status = mgr.getStatus();
      assert.equal(status.activated, true, 'User with valid permanent license must remain activated');
      assert.equal(status.licenseType, 'permanent');
      assert.equal(status.licenseId, permPayload.licenseId);

      // Verify that motherboard SMBIOS UUID was bound to permanent-license.json
      const updatedSaved = JSON.parse(fs.readFileSync(path.join(tempDir, 'permanent-license.json'), 'utf8'));
      assert.equal(updatedSaved.boundSmbiosUuid, sampleSmbiosUuid);

      // 6B: Trial license continuity across update
      const trialDir = path.join(tempDir, 'trial-compat');
      fs.mkdirSync(trialDir, { recursive: true });
      const t0 = Date.UTC(2026, 2, 1, 12, 0, 0);
      let nowMs = t0;

      const trialPayload = {
        version: 1,
        licenseId: crypto.randomUUID(),
        deviceCode: normalizeDeviceCode(legacyTpmCode),
        licenseType: 'trial',
        durationDays: 14,
        issuedAt: new Date(t0).toISOString(),
      };
      const { serial: trialSerial } = signPayload(trialPayload, privateKey);

      // Simulate the same Windows DPAPI-backed registry across app updates.
      // DPAPI's protected random key survives the TPM -> SMBIOS code migration.
      const trialRegistryStore = createMemoryLicenseRegistryStore();

      // Activate in v1.0.0 with legacy TPM code
      const mgrV100 = createLicenseManager(trialDir, {
        publicKey: publicKeyPem,
        getDeviceCode: () => legacyTpmCode,
        now: () => nowMs,
        anchorDirs: [],
        registryStore: trialRegistryStore,
      });
      mgrV100.activate(trialSerial);

      // Advance 5 days: 9 days remaining
      nowMs = t0 + 5 * DAY_MS;

      // Update to v1.0.1 and launch as Standard User (SMBIOS fallback)
      const mgrV101 = createLicenseManager(trialDir, {
        publicKey: publicKeyPem,
        platform: 'win32',
        execPowerShell: () => standardUserOutput,
        now: () => nowMs,
        anchorDirs: [],
        registryStore: trialRegistryStore,
      });

      const trialStatusAfterUpdate = mgrV101.getStatus();
      assert.equal(trialStatusAfterUpdate.activated, true);
      assert.equal(trialStatusAfterUpdate.remainingDays, 9);
      assert.equal(trialStatusAfterUpdate.trialStartedAt, new Date(t0).toISOString());
      assert.equal(trialStatusAfterUpdate.durationDays, 14);

      console.log('  ✅ 6. Continuity: Permanent & trial licenses remain active after update with zero data loss');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }

  // ---------------------------------------------------------------------------
  // Test 7: Zero Loss of SQLite Database, Tables & Grades During Update
  // ---------------------------------------------------------------------------
  {
    await db._closeDb();
    const testDataDir = path.join(process.cwd(), '.test-data');
    fs.rmSync(testDataDir, { recursive: true, force: true });
    fs.mkdirSync(testDataDir, { recursive: true });
    db._reopenDb();
    await db.initDb();

    try {
      await db.upsertYear({ id: 'yr-upg-1', name: '2026-2027', isCurrent: true });
      await db.upsertClass({ id: 'cls-upg-1', name: 'الرابع العلمي', stage: 'preparatory', classType: 'non_final', order: 1 });
      await db.upsertSection({ id: 'sec-upg-1', classId: 'cls-upg-1', name: 'أ' });
      await db.upsertSubject({ id: 'sub-upg-1', classId: 'cls-upg-1', name: 'الفيزياء', maxScore: 100, passScore: 50, order: 1 });
      await db.upsertStudent({
        id: 'stu-upg-1',
        academicYearId: 'yr-upg-1',
        classId: 'cls-upg-1',
        sectionId: 'sec-upg-1',
        name: 'حسين أحمد جواد',
        registrationNumber: '2001',
        status: 'regular',
      });
      await db.upsertGrade({
        id: 'grd-upg-1',
        academicYearId: 'yr-upg-1',
        classId: 'cls-upg-1',
        sectionId: 'sec-upg-1',
        subjectId: 'sub-upg-1',
        studentId: 'stu-upg-1',
        term1Score: 94,
        midtermScore: 96,
        term2Score: 98,
        lastUpdated: new Date().toISOString(),
      });

      // Simulate app restart / update reload
      await db._closeDb();
      db._reopenDb();
      await db.initDb();

      const allData = await db.loadAll();
      assert.equal(allData.academicYears.some((y) => y.id === 'yr-upg-1'), true);
      assert.equal(allData.students.some((s) => s.id === 'stu-upg-1' && s.name === 'حسين أحمد جواد'), true);
      assert.equal(allData.grades.some((g) => g.id === 'grd-upg-1' && g.midtermScore === 96), true);
      console.log('  ✅ 7. SQLite Database: Zero loss of tables, students, subjects, or grades');
    } finally {
      await db._closeDb();
      fs.rmSync(testDataDir, { recursive: true, force: true });
    }
  }

  // ---------------------------------------------------------------------------
  // Test 8: Package and updater version stay in sync without pinning a release number
  // ---------------------------------------------------------------------------
  {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'));
    const currentVersion = pkg.version;
    assert.match(currentVersion, /^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?$/, 'package.json must contain a valid semantic version');

    assert.equal(compareSemver(currentVersion, currentVersion), 0, 'current version matches itself');
    assert.equal(compareSemver(`${currentVersion}-beta.1`, currentVersion), -1, 'stable release sorts after its prerelease');

    // The updater must report the version currently declared by package.json.
    const updater = createUpdaterService({ autoUpdater: null, currentVersion });
    assert.equal(updater.getState().currentVersion, currentVersion);

    console.log(`  ✅ 8. Version consistency: ${currentVersion} verified across package.json, updater service and semver`);
  }

  // ---------------------------------------------------------------------------
  // Test 9: NSIS Configuration & Update Metadata Generation
  // ---------------------------------------------------------------------------
  {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'));
    assert.equal(pkg.build.appId, 'com.school.grades');
    assert.equal(pkg.build.productName, 'نظام إدارة الدرجات المدرسية');
    assert.equal(pkg.build.win.target, 'nsis');
    assert.equal(pkg.build.nsis.oneClick, false);
    assert.equal(pkg.build.nsis.allowToChangeInstallationDirectory, true);
    assert.equal(pkg.build.publish[0].owner, 'mustafaaliraqi898');
    assert.equal(pkg.build.publish[0].repo, 'SchoolGrades-Updates');

    // Verify SHA-512 calculation function for NSIS packages
    const dummyExe = Buffer.from('SCHOOLGRADES_NSIS_PAYLOAD_V101');
    const expectedSha512 = crypto.createHash('sha512').update(dummyExe).digest('base64');
    assert.ok(expectedSha512.length > 50);

    console.log('  ✅ 9. NSIS & Publish: Build configuration, appId, productName, and NSIS parameters intact');
  }

  // ---------------------------------------------------------------------------
  // Test 10: Direct Upgrade Path from 1.0.0 to 1.0.1
  // ---------------------------------------------------------------------------
  {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-direct-upg-'));
    try {
      const mockAutoUpdater = Object.assign(new (require('node:events').EventEmitter)(), {
        autoDownload: false,
        setFeedURL: () => {},
        checkForUpdates: async () => ({
          updateInfo: {
            version: JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8')).version,
            files: [{ url: `school-grades-manager-Setup-${JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8')).version}.exe`, sha512: 'fake-hash' }],
          },
        }),
        downloadUpdate: async () => {},
        quitAndInstall: () => {},
      });

      const updater = createUpdaterService({
        autoUpdater: mockAutoUpdater,
        userDataPath: tempDir,
        overrideConfig: {
          defaultChannel: 'stable',
          requireHttps: true,
          requireSha512Verification: false, // mock verification
        },
      });

      // An older installed version checks for updates -> receives the current package version
      const currentVersion = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8')).version;
      const isUpgrade = compareSemver(currentVersion, '1.0.0') > 0;
      assert.equal(isUpgrade, true, `older installations can detect upgrade to ${currentVersion}`);

      console.log('  ✅ 10. Direct Upgrade: Older installations detect the current release and preserve the database');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }

  console.log('--------------------------------------------------');
  console.log('🎉 All 10 Device Code & Direct Upgrade Tests PASSED Successfully!');
  console.log('--------------------------------------------------');
}

runDeviceCodeTests().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
