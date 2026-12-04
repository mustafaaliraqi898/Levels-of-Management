const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { createLicenseManager, getDeviceCode, normalizeDeviceCode, parseLicenseCode } = require('../../electron/license-manager.cjs');

async function run() {
  const code = getDeviceCode();
  assert.match(code, /^[A-F0-9]{4}(?:-[A-F0-9]{4}){7}$/);
  assert.equal(normalizeDeviceCode(code), code.replace(/-/g, ''));
  assert.throws(() => parseLicenseCode('not-a-license'), /صيغة السيريال/);
  const directory = path.join(os.tmpdir(), 'levels-license-test-' + process.pid);
  fs.rmSync(directory, { recursive: true, force: true });
  const manager = createLicenseManager(directory);
  const status = manager.getStatus();
  assert.equal(status.activated, false);
  assert.equal(status.deviceCode, code);
  assert.throws(() => manager.assertActivated(), (error) => error.code === 'LICENSE_REQUIRED');
  fs.rmSync(directory, { recursive: true, force: true });
  console.log('Offline license tests passed.');
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
