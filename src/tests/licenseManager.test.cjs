const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  createLicenseManager,
  normalizeDeviceCode,
  parseLicenseCode
} = require('../../electron/license-manager.cjs');

async function run() {
  const deviceCode = 'A1B2-C3D4-E5F6-0708-1122-3344-5566-7788';
  const normalizedDevice = normalizeDeviceCode(deviceCode);
  assert.equal(normalizedDevice, 'A1B2C3D4E5F607081122334455667788');
  assert.throws(() => normalizeDeviceCode('not-a-device-code'), /رمز الجهاز/);

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
  const payload = {
    version: 1,
    licenseId: crypto.randomUUID(),
    deviceCode: normalizedDevice,
    edition: 'perpetual',
    issuedAt: new Date().toISOString()
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto.sign('sha256', Buffer.from(encodedPayload, 'utf8'), privateKey).toString('base64url');
  const serial = 'SGP1.' + encodedPayload + '.' + signature;

  const parsed = parseLicenseCode(serial, { publicKey: publicKeyPem, deviceCode });
  assert.equal(parsed.licenseId, payload.licenseId);
  assert.equal(parsed.edition, 'perpetual');

  assert.throws(() => parseLicenseCode(serial, {
    publicKey: publicKeyPem,
    deviceCode: 'FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF'
  }), /جهاز آخر/);

  const tampered = serial.replace(encodedPayload, Buffer.from(JSON.stringify({ ...payload, edition: 'trial' })).toString('base64url'));
  assert.throws(() => parseLicenseCode(tampered, { publicKey: publicKeyPem, deviceCode }), /التلاعب/);
  assert.throws(() => parseLicenseCode('SGP1.@@@.###', { publicKey: publicKeyPem, deviceCode }), /غير صالح/);

  const directory = path.join(os.tmpdir(), 'levels-license-test-' + process.pid);
  fs.rmSync(directory, { recursive: true, force: true });
  const manager = createLicenseManager(directory, {
    publicKey: publicKeyPem,
    getDeviceCode: () => deviceCode
  });
  assert.equal(manager.getStatus().activated, false);
  assert.throws(() => manager.assertActivated(), (error) => error.code === 'LICENSE_REQUIRED');

  const activated = manager.activate(serial);
  assert.equal(activated.activated, true);
  assert.equal(activated.deviceCode, deviceCode);
  assert.equal(manager.getStatus().licenseId, payload.licenseId);
  assert.equal(manager.assertActivated().activated, true);

  fs.rmSync(directory, { recursive: true, force: true });
  console.log('ECDSA SGP1 license tests passed.');
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
