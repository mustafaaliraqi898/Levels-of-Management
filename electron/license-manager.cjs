const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const PUBLIC_KEY = "-----BEGIN PUBLIC KEY-----\\nMIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAuS+svDSGBr2KTU6YGMCi\\nakOfO/sO2oa2bzYrC9Kbs7GRhI5YSuEU5xfOwwvceRsvkBT3tPIjRbhOPQk9VIj1\\nBrTmIiF+ALd1oqJu7/mmRq2CQ9fPw4XyvudekOJEnxMfHq7mOINreav/XxvUw4zD\\nfs0cLM5ob17o+DTxGzbdQU3WJ6wh6A9EJcUNajah9bsQ3A7jTe9toiGxoYacqxxB\\nbdHAA/y3UsiRYw8W3n2lMVFv09W8Lxfv6+YmGMtd9TryM+uYk2hJVjdUI+d+D5WY\\n+yvRe75vay37W+cber5pThkSwTzaZp+SxWdUqrolirYO/GalwxdY9UjGpyCDpvar\\nSDtibL/YEOCugbCrERPkk309xswRYsG8zfes4jPwBzJj4FVcyx8V53zVXVqxSjpn\\njTDelqeiELxI8rmF3TfTH3/abbus1Iiyk/ZLOiSfPsUX3krY5+H7qrMRKAR3WQxc\\n4JUNeZ5bD/weOsARK/2wBKLXyuzWLkxWgip3rqX4+mm/AgMBAAE=\\n-----END PUBLIC KEY-----";
const LICENSE_FILE = 'permanent-license.json';

function readTpmEndorsementKeyHash() {
  if (process.platform !== 'win32') {
    const error = new Error('تفعيل الترخيص مرتبط بهوية TPM على أجهزة Windows فقط.');
    error.code = 'LICENSE_DEVICE_UNSUPPORTED';
    throw error;
  }

  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$ek = Get-TpmEndorsementKeyInfo -HashAlgorithm Sha256",
    "if (-not $ek.IsPresent -or -not $ek.PublicKeyHash) { exit 23 }",
    "[Console]::WriteLine($ek.PublicKeyHash)",
  ].join('; ');

  let output;
  try {
    output = execFileSync('powershell.exe', [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      script,
    ], {
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 15000,
    });
  } catch {
    const error = new Error('تعذر قراءة هوية TPM. تأكد من وجود TPM 2.0 وتفعيله في BIOS وأن Windows يتعرف عليه.');
    error.code = 'LICENSE_TPM_UNAVAILABLE';
    throw error;
  }

  const hash = String(output || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(hash)) {
    const error = new Error('لم يرجع TPM بصمة EK صالحة. لا يمكن إصدار ترخيص آمن لهذا الجهاز.');
    error.code = 'LICENSE_TPM_INVALID';
    throw error;
  }
  return hash;
}

function getDeviceCodeFromTpmHash(tpmEkHash) {
  const normalizedHash = String(tpmEkHash || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalizedHash)) {
    throw new Error('بصمة TPM غير صالحة.');
  }
  const digest = crypto.createHash('sha256')
    .update('LevelsOfManagement|permanent-license|v2|TPM-EK-SHA256|' + normalizedHash)
    .digest('hex')
    .slice(0, 32)
    .toUpperCase();
  return digest.match(/.{1,4}/g).join('-');
}

function getDeviceCode() {
  return getDeviceCodeFromTpmHash(readTpmEndorsementKeyHash());
}

function normalizeDeviceCode(value) {
  return String(value || '').replace(/[^a-f0-9]/gi, '').toUpperCase();
}

function parseLicenseCode(code) {
  const parts = String(code || '').trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'SGP1') throw new Error('صيغة السيريال غير صحيحة.');
  const payloadBytes = Buffer.from(parts[1], 'base64url');
  const signature = Buffer.from(parts[2], 'base64url');
  if (!payloadBytes.length || !signature.length) throw new Error('السيريال غير مكتمل.');
  const valid = crypto.verify('RSA-SHA256', Buffer.from(parts[1], 'utf8'), PUBLIC_KEY, signature);
  if (!valid) throw new Error('السيريال غير معتمد أو تم التلاعب به.');
  let payload;
  try { payload = JSON.parse(payloadBytes.toString('utf8')); }
  catch { throw new Error('بيانات السيريال تالفة.'); }
  if (payload.version !== 1 || payload.edition !== 'perpetual' || !payload.licenseId || !payload.deviceCode) {
    throw new Error('نوع الترخيص أو بياناته غير مدعومة.');
  }
  if (normalizeDeviceCode(payload.deviceCode) !== normalizeDeviceCode(getDeviceCode())) {
    throw new Error('هذا السيريال مخصص لجهاز آخر.');
  }
  return payload;
}

function createLicenseManager(userDataPath) {
  const licensePath = path.join(userDataPath, LICENSE_FILE);
  function getStatus() {
    let deviceCode = '';
    try {
      deviceCode = getDeviceCode();
      if (!fs.existsSync(licensePath)) return { activated: false, deviceCode, deviceIdentity: 'TPM EK' };
      const saved = JSON.parse(fs.readFileSync(licensePath, 'utf8'));
      const payload = parseLicenseCode(saved.licenseCode);
      return {
        activated: true,
        deviceCode,
        deviceIdentity: 'TPM EK',
        licenseId: payload.licenseId,
        issuedAt: payload.issuedAt,
        edition: 'perpetual',
      };
    } catch (error) {
      return {
        activated: false,
        deviceCode,
        deviceIdentity: 'TPM EK',
        error: error.message || 'ملف الترخيص غير صالح.',
        errorCode: error.code || 'LICENSE_INVALID',
      };
    }
  }
  function activate(licenseCode) {
    const payload = parseLicenseCode(licenseCode);
    const tempPath = licensePath + '.tmp';
    fs.mkdirSync(userDataPath, { recursive: true });
    fs.writeFileSync(tempPath, JSON.stringify({ licenseCode: String(licenseCode).trim() }), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tempPath, licensePath);
    return getStatus();
  }
  function assertActivated() {
    const status = getStatus();
    if (!status.activated) {
      const error = new Error(status.error || 'يجب تفعيل البرنامج بسيريال صالح قبل استخدامه.');
      error.code = 'LICENSE_REQUIRED';
      throw error;
    }
    return status;
  }
  return { getStatus, activate, assertActivated };
}

module.exports = {
  createLicenseManager,
  getDeviceCode,
  getDeviceCodeFromTpmHash,
  readTpmEndorsementKeyHash,
  parseLicenseCode,
  normalizeDeviceCode,
};
