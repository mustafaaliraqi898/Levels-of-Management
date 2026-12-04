const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const {
  createLicenseManager,
  getDeviceCode,
  getDeviceCodeFromTpmHash,
  normalizeDeviceCode,
  parseLicenseCode,
} = require('../../electron/license-manager.cjs');

async function run() {
  const sampleEkHash = 'a'.repeat(64);
  const code = getDeviceCodeFromTpmHash(sampleEkHash);
  assert.match(code, /^[A-F0-9]{4}(?:-[A-F0-9]{4}){7}$/);
  assert.equal(normalizeDeviceCode(code), code.replace(/-/g, ''));
  assert.equal(getDeviceCodeFromTpmHash(sampleEkHash), code);
  assert.notEqual(getDeviceCodeFromTpmHash('b'.repeat(64)), code);
  assert.throws(() => getDeviceCodeFromTpmHash('not-a-hash'), /بصمة TPM غير صالحة/);
  assert.throws(() => parseLicenseCode('not-a-license'), /صيغة السيريال/);

  if (process.platform !== 'win32') {
    assert.throws(() => getDeviceCode(), (error) => error.code === 'LICENSE_DEVICE_UNSUPPORTED');
  }

  const directory = path.join(os.tmpdir(), 'levels-license-test-' + process.pid);
  fs.rmSync(directory, { recursive: true, force: true });
  const manager = createLicenseManager(directory);
  const status = manager.getStatus();
  assert.equal(status.activated, false);
  assert.throws(() => manager.assertActivated(), (error) => error.code === 'LICENSE_REQUIRED');
  fs.rmSync(directory, { recursive: true, force: true });
  console.log('TPM-bound offline license tests passed.');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
