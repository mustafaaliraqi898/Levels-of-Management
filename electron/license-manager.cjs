const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const PUBLIC_KEY = "-----BEGIN PUBLIC KEY-----\nMIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAuS+svDSGBr2KTU6YGMCi\nakOfO/sO2oa2bzYrC9Kbs7GRhI5YSuEU5xfOwwvceRsvkBT3tPIjRbhOPQk9VIj1\nBrTmIiF+ALd1oqJu7/mmRq2CQ9fPw4XyvudekOJEnxMfHq7mOINreav/XxvUw4zD\nfs0cLM5ob17o+DTxGzbdQU3WJ6wh6A9EJcUNajah9bsQ3A7jTe9toiGxoYacqxxB\nbdHAA/y3UsiRYw8W3n2lMVFv09W8Lxfv6+YmGMtd9TryM+uYk2hJVjdUI+d+D5WY\n+yvRe75vay37W+cber5pThkSwTzaZp+SxWdUqrolirYO/GalwxdY9UjGpyCDpvar\nSDtibL/YEOCugbCrERPkk309xswRYsG8zfes4jPwBzJj4FVcyx8V53zVXVqxSjpn\njTDelqeiELxI8rmF3TfTH3/abbus1Iiyk/ZLOiSfPsUX3krY5+H7qrMRKAR3WQxc\n4JUNeZ5bD/weOsARK/2wBKLXyuzWLkxWgip3rqX4+mm/AgMBAAE=\n-----END PUBLIC KEY-----";
const LICENSE_FILE = 'permanent-license.json';

function getMachineIdentity() {
  if (process.platform === 'win32') {
    const output = execFileSync('reg.exe', [
      'query',
      'HKLM\\SOFTWARE\\Microsoft\\Cryptography',
      '/v',
      'MachineGuid',
    ], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const match = output.match(/MachineGuid\\s+REG_SZ\\s+([^\\r\\n]+)/i);
    if (!match) throw new Error('تعذر قراءة معرّف الجهاز من Windows.');
    return match[1].trim().toLowerCase();
  }
  return [os.hostname(), os.platform(), os.arch(), os.cpus()[0]?.model || ''].join('|');
}

function normalizeDeviceCode(value) {
  return String(value || '').replace(/[^a-f0-9]/gi, '').toUpperCase();
}

function getDeviceCode() {
  const digest = crypto.createHash('sha256')
    .update('LevelsOfManagement|permanent-license|v1|' + getMachineIdentity())
    .digest('hex')
    .slice(0, 32)
    .toUpperCase();
  return digest.match(/.{1,4}/g).join('-');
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
    const deviceCode = getDeviceCode();
    try {
      if (!fs.existsSync(licensePath)) return { activated: false, deviceCode };
      const saved = JSON.parse(fs.readFileSync(licensePath, 'utf8'));
      const payload = parseLicenseCode(saved.licenseCode);
      return {
        activated: true,
        deviceCode,
        licenseId: payload.licenseId,
        issuedAt: payload.issuedAt,
        edition: 'perpetual',
      };
    } catch (error) {
      return { activated: false, deviceCode, error: error.message || 'ملف الترخيص غير صالح.' };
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
      const error = new Error('يجب تفعيل البرنامج بسيريال صالح قبل استخدامه.');
      error.code = 'LICENSE_REQUIRED';
      throw error;
    }
    return status;
  }
  return { getStatus, activate, assertActivated };
}

module.exports = { createLicenseManager, getDeviceCode, parseLicenseCode, normalizeDeviceCode };
