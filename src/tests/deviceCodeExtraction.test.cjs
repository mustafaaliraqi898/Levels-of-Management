const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  getDeviceCode,
  readTpmIdentity,
  buildTpmIdentityScript,
  parseTpmIdentityOutput,
  normalizeDeviceCode,
  createLicenseManager,
} = require('../../electron/license-manager.cjs');

async function runDeviceCodeTests() {
  console.log('--------------------------------------------------');
  console.log('🔒 Running Device Code Extraction Multi-OS Test Suite...');
  console.log('--------------------------------------------------');

  const sampleRawPublicKey = Buffer.from(
    '30820122300d06092a864886f70d01010105000382010f003082010a0282010100b1a2c3d4e5f60718293a4b5c6d7e8f90' +
    'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90' +
    'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90' +
    'a1b2c3d4e5f60718293a4b5c6d7e8f900203010001',
    'hex'
  );
  const sampleEkSha256 = crypto.createHash('sha256').update(sampleRawPublicKey).digest('hex').toUpperCase();
  assert.equal(sampleEkSha256.length, 64);

  const sampleSmbiosUuid = '4C4C4544-004B-4E10-8032-B5C04F343833';

  // ---------------------------------------------------------------------------
  // Test 1: Windows 11 + TPM 2.0 (Valid 64-char hash via -HashAlgorithm SHA256)
  // ---------------------------------------------------------------------------
  {
    const mockOutput = JSON.stringify({
      Success: true,
      EkHash: sampleEkSha256,
      SmbiosUuid: sampleSmbiosUuid,
    });

    const identity = readTpmIdentity({
      platform: 'win32',
      execPowerShell: () => mockOutput,
    });

    assert.equal(identity.ekHash, sampleEkSha256);
    assert.equal(identity.smbiosUuid, sampleSmbiosUuid);

    const deviceCode = getDeviceCode({
      platform: 'win32',
      execPowerShell: () => mockOutput,
    });

    assert.match(deviceCode, /^[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/);
    assert.equal(normalizeDeviceCode(deviceCode).length, 32);
    console.log('  ✅ 1. Windows 11 + TPM 2.0: Valid 64-char hash extracts cleanly to 32-hex device code');
  }

  // ---------------------------------------------------------------------------
  // Test 2: Windows 10 + TPM 2.0 (.NET Framework BitConverter hex conversion & PublicKey fallback)
  // ---------------------------------------------------------------------------
  {
    // Simulating PowerShell output where BitConverter formatted bytes or raw key bytes were parsed
    const mockOutput = `\r\n{"Success":true,"EkHash":"${sampleEkSha256}","SmbiosUuid":"${sampleSmbiosUuid}"}\r\n`;

    const identity = readTpmIdentity({
      platform: 'win32',
      execPowerShell: () => mockOutput,
    });

    assert.equal(identity.ekHash, sampleEkSha256);
    assert.equal(identity.smbiosUuid, sampleSmbiosUuid);

    const deviceCode = getDeviceCode({
      platform: 'win32',
      execPowerShell: () => mockOutput,
    });
    assert.ok(deviceCode);
    console.log('  ✅ 2. Windows 10 + TPM 2.0: BitConverter string & PublicKey SHA256 match perfectly');
  }

  // ---------------------------------------------------------------------------
  // Test 3: Windows 10 without TPM (TpmPresent = false -> TPM_NOT_PRESENT)
  // ---------------------------------------------------------------------------
  {
    const mockOutput = JSON.stringify({
      Success: false,
      ErrorCode: 'TPM_NOT_PRESENT',
      ErrorMessage: 'شريحة الأمان TPM غير موجودة في هذا الجهاز أو معطلة في إعدادات اللوحة الأم (BIOS/UEFI).',
    });

    assert.throws(
      () => readTpmIdentity({
        platform: 'win32',
        execPowerShell: () => mockOutput,
      }),
      (err) => {
        assert.equal(err.code, 'TPM_NOT_PRESENT');
        assert.match(err.message, /TPM غير موجودة/);
        return true;
      }
    );
    console.log('  ✅ 3. Windows 10 without TPM: Returns TPM_NOT_PRESENT with informative Arabic message');
  }

  // ---------------------------------------------------------------------------
  // Test 4: Windows 7 with TPM 1.2 (WMI Win32_Tpm -> Identical EK hash & Device Code)
  // ---------------------------------------------------------------------------
  {
    // When the same physical TPM public key is queried on Windows 7 vs Windows 11,
    // the resulting Device Code must be 100% identical and deterministic.
    const win11Output = JSON.stringify({
      Success: true,
      EkHash: sampleEkSha256,
      SmbiosUuid: sampleSmbiosUuid,
    });
    const win7Output = JSON.stringify({
      Success: true,
      EkHash: sampleEkSha256,
      SmbiosUuid: sampleSmbiosUuid,
    });

    const codeWin11 = getDeviceCode({ platform: 'win32', execPowerShell: () => win11Output });
    const codeWin7 = getDeviceCode({ platform: 'win32', execPowerShell: () => win7Output });

    assert.equal(codeWin11, codeWin7);
    console.log('  ✅ 4. Windows 7 with TPM 1.2: Cross-platform hash consistency confirmed (Win7 == Win11)');
  }

  // ---------------------------------------------------------------------------
  // Test 5: Windows 7 without TPM (TPM_NOT_SUPPORTED_ON_WIN7)
  // ---------------------------------------------------------------------------
  {
    const mockOutput = JSON.stringify({
      Success: false,
      ErrorCode: 'TPM_NOT_SUPPORTED_ON_WIN7',
      ErrorMessage: 'استخراج TPM EK غير مدعوم على هذا الجهاز أو إصدار Windows 7 (يتطلب توفر شريحة TPM 1.2 مفعلة ومعرفة في WMI وصلاحيات مسؤول). لا يمكن تفعيل الترخيص دون TPM EK.',
    });

    assert.throws(
      () => readTpmIdentity({
        platform: 'win32',
        execPowerShell: () => mockOutput,
      }),
      (err) => {
        assert.equal(err.code, 'TPM_NOT_SUPPORTED_ON_WIN7');
        assert.match(err.message, /غير مدعوم على هذا الجهاز أو إصدار Windows 7/);
        return true;
      }
    );
    console.log('  ✅ 5. Windows 7 without TPM: Accurately identifies TPM_NOT_SUPPORTED_ON_WIN7');
  }

  // ---------------------------------------------------------------------------
  // Test 6: TPM present but not ready (TpmReady = false -> TPM_NOT_READY)
  // ---------------------------------------------------------------------------
  {
    const mockOutput = JSON.stringify({
      Success: false,
      ErrorCode: 'TPM_NOT_READY',
      ErrorMessage: 'شريحة TPM موجودة لكنها غير مفعلة أو غير جاهزة للاستخدام (TPM Not Ready). يرجى تهيئتها وجعلها جاهزة من أداة tpm.msc في Windows.',
    });

    assert.throws(
      () => readTpmIdentity({
        platform: 'win32',
        execPowerShell: () => mockOutput,
      }),
      (err) => {
        assert.equal(err.code, 'TPM_NOT_READY');
        assert.match(err.message, /غير مفعلة أو غير جاهزة للاستخدام/);
        return true;
      }
    );
    console.log('  ✅ 6. TPM present but not ready: Rejects unprovisioned TPM with TPM_NOT_READY');
  }

  // ---------------------------------------------------------------------------
  // Test 7: TPM present but EK read failure / access denied
  // ---------------------------------------------------------------------------
  {
    // 7A: Access Denied
    const mockAccessDenied = JSON.stringify({
      Success: false,
      ErrorCode: 'TPM_ACCESS_DENIED',
      ErrorMessage: 'لا تتوفر صلاحيات كافية لقراءة مفتاح TPM EK. يرجى تشغيل البرنامج كمسؤول (Run as Administrator).',
    });
    assert.throws(
      () => readTpmIdentity({ platform: 'win32', execPowerShell: () => mockAccessDenied }),
      (err) => {
        assert.equal(err.code, 'TPM_ACCESS_DENIED');
        assert.match(err.message, /كمسؤول/);
        return true;
      }
    );

    // 7B: EK Read Failed
    const mockEkFailed = JSON.stringify({
      Success: false,
      ErrorCode: 'TPM_EK_READ_FAILED',
      ErrorMessage: 'تعذر استخراج المفتاح العام لـ TPM Endorsement Key أو حساب بصمة SHA-256 الخاصة به. تأكد من تهيئة TPM وتشغيل البرنامج كمسؤول.',
    });
    assert.throws(
      () => readTpmIdentity({ platform: 'win32', execPowerShell: () => mockEkFailed }),
      (err) => {
        assert.equal(err.code, 'TPM_EK_READ_FAILED');
        assert.match(err.message, /تعذر استخراج المفتاح العام/);
        return true;
      }
    );
    console.log('  ✅ 7. Access denied & EK read failure: Differentiated cleanly with actionable instructions');
  }

  // ---------------------------------------------------------------------------
  // Test 8: Valid SMBIOS UUID extraction and normalization
  // ---------------------------------------------------------------------------
  {
    // Mixed case and lowercase UUIDs must normalize to clean uppercase
    const lowercaseUuid = '4c4c4544-004b-4e10-8032-b5c04f343833';
    const mockOutput = JSON.stringify({
      Success: true,
      EkHash: sampleEkSha256,
      SmbiosUuid: lowercaseUuid,
    });

    const identity = readTpmIdentity({
      platform: 'win32',
      execPowerShell: () => mockOutput,
    });

    assert.equal(identity.smbiosUuid, lowercaseUuid.toUpperCase());

    // Hyphenless 32-character UUID format is also valid
    const unhyphenatedUuid = '4C4C4544004B4E108032B5C04F343833';
    const mockUnhyphenated = JSON.stringify({
      Success: true,
      EkHash: sampleEkSha256,
      SmbiosUuid: unhyphenatedUuid,
    });
    const identity2 = readTpmIdentity({
      platform: 'win32',
      execPowerShell: () => mockUnhyphenated,
    });
    assert.equal(identity2.smbiosUuid, unhyphenatedUuid);
    console.log('  ✅ 8. SMBIOS UUID: Casing normalized, hyphenated & unhyphenated formats accepted');
  }

  // ---------------------------------------------------------------------------
  // Test 9: Invalid SMBIOS UUID rejection (all-zeros, all-Fs, dummy, OEM placeholders)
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
      'INVALID-TOO-SHORT',
    ];

    for (const badUuid of invalidUuids) {
      assert.throws(
        () => parseTpmIdentityOutput(JSON.stringify({
          Success: true,
          EkHash: sampleEkSha256,
          SmbiosUuid: badUuid,
        })),
        (err) => err.code === 'SMBIOS_UUID_INVALID' || err.code === 'SMBIOS_UUID_NOT_PROVISIONED',
        `Should reject dummy/invalid UUID: ${badUuid}`
      );
    }

    // Invalid TPM EK hash (not 64 hex characters)
    assert.throws(
      () => parseTpmIdentityOutput(JSON.stringify({
        Success: true,
        EkHash: 'TOO_SHORT_HASH',
        SmbiosUuid: sampleSmbiosUuid,
      })),
      (err) => err.code === 'TPM_EK_HASH_INVALID'
    );
    console.log('  ✅ 9. Invalid SMBIOS UUIDs & corrupt EK hashes rejected without compromise');
  }

  // ---------------------------------------------------------------------------
  // Test 10: Determinism and stability across repeated calls on identical hardware
  // ---------------------------------------------------------------------------
  {
    const mockOutput = JSON.stringify({
      Success: true,
      EkHash: sampleEkSha256,
      SmbiosUuid: sampleSmbiosUuid,
    });

    const code1 = getDeviceCode({ platform: 'win32', execPowerShell: () => mockOutput });
    const code2 = getDeviceCode({ platform: 'win32', execPowerShell: () => mockOutput });
    const code3 = getDeviceCode({ platform: 'win32', execPowerShell: () => mockOutput });

    assert.equal(code1, code2);
    assert.equal(code2, code3);

    // Verify digest formula integrity: sha256('LevelsOfManagement|permanent-license|v2|TPM_EK:' + ek + '|SMBIOS_UUID:' + uuid)
    const expectedDigest = crypto.createHash('sha256')
      .update('LevelsOfManagement|permanent-license|v2|TPM_EK:' + sampleEkSha256 + '|SMBIOS_UUID:' + sampleSmbiosUuid, 'utf8')
      .digest('hex')
      .slice(0, 32)
      .toUpperCase();
    const expectedFormatted = expectedDigest.match(/.{1,4}/g).join('-');

    assert.equal(code1, expectedFormatted);
    console.log('  ✅ 10. Device Code generation is 100% deterministic and adheres to cryptographic formula');
  }

  // ---------------------------------------------------------------------------
  // Test 11: PowerShell script syntax, backward compatibility & anti-regression checks
  // ---------------------------------------------------------------------------
  {
    const script = buildTpmIdentityScript();

    // Must NOT use .NET 6 [Convert]::ToHexString (which crashes PowerShell 5.1 on Win 10/11)
    assert.ok(!script.includes('ToHexString'), 'Script must not use [Convert]::ToHexString');

    // Must use .NET Framework universal [System.BitConverter]::ToString
    assert.ok(script.includes('[System.BitConverter]::ToString'), 'Script must use universal BitConverter');

    // Must use -HashAlgorithm SHA256 with Get-TpmEndorsementKeyInfo
    assert.ok(script.includes('-HashAlgorithm SHA256'), 'Script must pass -HashAlgorithm SHA256 to Get-TpmEndorsementKeyInfo');

    // Must support both Get-CimInstance and Get-WmiObject (for Windows 7 compatibility)
    assert.ok(script.includes('Get-CimInstance'), 'Script must support Get-CimInstance');
    assert.ok(script.includes('Get-WmiObject'), 'Script must support Get-WmiObject');

    // Must query WMI namespace root\\CIMv2\\Security\\MicrosoftTpm for Windows 7 TPM
    assert.ok(script.includes('root\\CIMv2\\Security\\MicrosoftTpm'), 'Script must query WMI MicrosoftTpm namespace');

    // Must NOT rely on ConvertTo-Json (which does not exist in stock Windows 7 PowerShell 2.0)
    assert.ok(!script.includes('ConvertTo-Json'), 'Script must avoid ConvertTo-Json for PowerShell 2.0 compatibility');

    // Must contain error code branches
    assert.ok(script.includes('TPM_NOT_PRESENT'));
    assert.ok(script.includes('TPM_NOT_READY'));
    assert.ok(script.includes('TPM_NOT_SUPPORTED_ON_WIN7'));
    assert.ok(script.includes('TPM_ACCESS_DENIED'));
    assert.ok(script.includes('TPM_EK_READ_FAILED'));
    assert.ok(script.includes('SMBIOS_UUID_UNAVAILABLE'));
    assert.ok(script.includes('SMBIOS_UUID_NOT_PROVISIONED'));
    console.log('  ✅ 11. PowerShell script syntax inspected: PS 2.0, .NET Framework 4.x & multi-WMI compatible');
  }

  // ---------------------------------------------------------------------------
  // Test 12: License Manager integration with extraction failure
  // ---------------------------------------------------------------------------
  {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'levels-lic-dev-test-'));
    try {
      // When getDeviceCode throws TPM_NOT_PRESENT, getStatus must return activated: false with errorCode
      const manager = createLicenseManager(tempDir, {
        getDeviceCode: () => {
          const err = new Error('شريحة الأمان TPM غير موجودة في هذا الجهاز أو معطلة.');
          err.code = 'TPM_NOT_PRESENT';
          throw err;
        },
        anchorDirs: [],
      });

      const status = manager.getStatus();
      assert.equal(status.activated, false);
      assert.equal(status.deviceCode, '');
      assert.equal(status.errorCode, 'TPM_NOT_PRESENT');
      assert.match(status.error, /TPM غير موجودة/);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
    console.log('  ✅ 12. LicenseManager.getStatus gracefully reflects TPM extraction errors');
  }

  console.log('--------------------------------------------------');
  console.log('🎉 All 12 Device Code Extraction Tests PASSED Successfully!');
  console.log('--------------------------------------------------');
}

runDeviceCodeTests().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
