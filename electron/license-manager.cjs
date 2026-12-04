const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const LICENSE_FILE = 'permanent-license.json';

function normalizeDeviceCode(value) {
  const normalized = String(value || '').replace(/[^a-f0-9]/gi, '').toUpperCase();
  if (!/^[A-F0-9]{32}$/.test(normalized)) throw new Error('رمز الجهاز غير صالح.');
  return normalized;
}

function readTpmIdentity() {
  if (process.platform !== 'win32') {
    throw new Error('قراءة TPM EK وSMBIOS UUID متاحة على Windows فقط.');
  }

  const script = [
    "$ErrorActionPreference = 'Stop'",
    "Import-Module TrustedPlatformModule -ErrorAction Stop",
    "$ek = Get-TpmEndorsementKeyInfo -HashAlgorithm sha256",
    "$uuid = (Get-CimInstance -ClassName Win32_ComputerSystemProduct -ErrorAction Stop).UUID",
    "if (-not $ek -or -not $ek.PublicKeyHash) { throw 'TPM EK hash unavailable' }",
    "if (-not $uuid) { throw 'SMBIOS UUID unavailable' }",
    "$raw = $ek.PublicKeyHash",
    "if ($raw -is [byte[]]) { $ekHash = [Convert]::ToHexString($raw) } else { $ekHash = ([string]$raw -replace '[^A-Fa-f0-9]', '').ToUpperInvariant() }",
    "$uuid = ([string]$uuid).Trim().ToUpperInvariant()",
    "if ($uuid -match '^0{8}-0{4}-0{4}-0{4}-0{12}$' -or $uuid -match '^F{8}-F{4}-F{4}-F{4}-F{12}$') { throw 'SMBIOS UUID is not provisioned' }",
    "[pscustomobject]@{ EkHash = $ekHash; SmbiosUuid = $uuid } | ConvertTo-Json -Compress"
  ].join('; ');

  let output;
  try {
    output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 15000
    });
  } catch (error) {
    const detail = String(error.stderr || error.message || '').trim();
    throw new Error('تعذر قراءة TPM EK أو SMBIOS UUID. تأكد من وجود TPM وتفعيل خدمة Trusted Platform Module.' + (detail ? ' ' + detail.slice(0, 300) : ''));
  }

  let identity;
  try { identity = JSON.parse(output.trim()); }
  catch { throw new Error('تعذر تحليل بيانات هوية الجهاز من Windows.'); }

  const ekHash = String(identity.EkHash || '').replace(/[^A-F0-9]/gi, '').toUpperCase();
  const smbiosUuid = String(identity.SmbiosUuid || '').trim().toUpperCase();
  if (!/^[A-F0-9]{32,}$/.test(ekHash)) throw new Error('قيمة TPM EK غير صالحة أو غير متاحة.');
  if (!/^[A-F0-9-]{32,36}$/.test(smbiosUuid)) throw new Error('قيمة SMBIOS UUID غير صالحة.');
  return { ekHash, smbiosUuid };
}

function getDeviceCode() {
  const { ekHash, smbiosUuid } = readTpmIdentity();
  const digest = crypto.createHash('sha256')
    .update('LevelsOfManagement|permanent-license|v2|TPM_EK:' + ekHash + '|SMBIOS_UUID:' + smbiosUuid, 'utf8')
    .digest('hex')
    .slice(0, 32)
    .toUpperCase();
  return digest.match(/.{1,4}/g).join('-');
}

function getPublicKey(publicKeyOverride) {
  if (publicKeyOverride) return publicKeyOverride;
  if (process.env.LEVELS_LICENSE_PUBLIC_KEY) return process.env.LEVELS_LICENSE_PUBLIC_KEY.replace(/\\n/g, '\n');
  const keyPath = process.env.LEVELS_LICENSE_PUBLIC_KEY_PATH
    ? path.resolve(process.env.LEVELS_LICENSE_PUBLIC_KEY_PATH)
    : (process.resourcesPath
      ? path.join(process.resourcesPath, 'license-public-key.pem')
      : path.join(__dirname, '..', 'resources', 'license-public-key.pem'));
  if (!fs.existsSync(keyPath)) {
    throw new Error('مفتاح التحقق العام غير مثبت. انسخ المفتاح العام من تطبيق الهاتف إلى resources/license-public-key.pem ثم أعد بناء البرنامج.');
  }
  const key = fs.readFileSync(keyPath, 'utf8').trim();
  if (!key.includes('-----BEGIN PUBLIC KEY-----') || !key.includes('-----END PUBLIC KEY-----') || key.includes('PASTE_ANDROID_PUBLIC_KEY_HERE')) {
    throw new Error('ملف المفتاح العام غير مهيأ. استبدل محتواه بالمفتاح العام المنسوخ من تطبيق الهاتف.');
  }
  return key;
}

function decodeBase64Url(value, label) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error(label + ' غير صالح.');
  const bytes = Buffer.from(value, 'base64url');
  if (!bytes.length || bytes.toString('base64url') !== value) throw new Error(label + ' غير صالح.');
  return bytes;
}

function parseLicenseCode(code, options = {}) {
  const parts = String(code || '').trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'SGP1') throw new Error('صيغة السيريال غير صحيحة.');
  const payloadBytes = decodeBase64Url(parts[1], 'بيانات السيريال');
  const signature = decodeBase64Url(parts[2], 'التوقيع الرقمي');
  const publicKey = getPublicKey(options.publicKey);
  const valid = crypto.verify('sha256', Buffer.from(parts[1], 'utf8'), publicKey, signature);
  if (!valid) throw new Error('السيريال غير معتمد أو تم التلاعب به.');
  let payload;
  try { payload = JSON.parse(payloadBytes.toString('utf8')); }
  catch { throw new Error('بيانات السيريال تالفة.'); }
  if (payload.version !== 1 || payload.edition !== 'perpetual' || !payload.licenseId || !payload.deviceCode || !payload.issuedAt) {
    throw new Error('نوع الترخيص أو بياناته غير مدعومة.');
  }
  if (normalizeDeviceCode(payload.deviceCode) !== normalizeDeviceCode(options.deviceCode || getDeviceCode())) {
    throw new Error('هذا السيريال مخصص لجهاز آخر.');
  }
  const issuedAt = Date.parse(payload.issuedAt);
  if (!Number.isFinite(issuedAt)) throw new Error('تاريخ إصدار الترخيص غير صالح.');
  return payload;
}

function createLicenseManager(userDataPath, options = {}) {
  const licensePath = path.join(userDataPath, LICENSE_FILE);
  const readDeviceCode = options.getDeviceCode || getDeviceCode;
  function getStatus() {
    let deviceCode = '';
    try {
      deviceCode = readDeviceCode();
      if (!fs.existsSync(licensePath)) return { activated: false, deviceCode };
      const saved = JSON.parse(fs.readFileSync(licensePath, 'utf8'));
      const payload = parseLicenseCode(saved.licenseCode, {
        publicKey: options.publicKey,
        deviceCode: normalizeDeviceCode(deviceCode)
      });
      return {
        activated: true,
        deviceCode,
        licenseId: payload.licenseId,
        issuedAt: payload.issuedAt,
        edition: 'perpetual'
      };
    } catch (error) {
      return { activated: false, deviceCode, error: error.message || 'ملف الترخيص غير صالح.' };
    }
  }
  function activate(licenseCode) {
    const deviceCode = readDeviceCode();
    const payload = parseLicenseCode(licenseCode, {
      publicKey: options.publicKey,
      deviceCode: normalizeDeviceCode(deviceCode)
    });
    const tempPath = licensePath + '.tmp';
    fs.mkdirSync(userDataPath, { recursive: true });
    fs.writeFileSync(tempPath, JSON.stringify({ licenseCode: String(licenseCode).trim() }), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tempPath, licensePath);
    return getStatus();
  }
  function assertActivated() {
    const status = getStatus();
    if (!status.activated) {
      const error = new Error('يجب تفعيل البرنامج بسيريال صالح قبل استخدامه.');
      error.code = 'LICENSE_REQUIRED';
      throw error;
    }
    return status;
  }
  return { getStatus, activate, assertActivated };
}

module.exports = { createLicenseManager, getDeviceCode, parseLicenseCode, normalizeDeviceCode, readTpmIdentity };
