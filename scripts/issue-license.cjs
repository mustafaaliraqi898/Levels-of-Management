#!/usr/bin/env node
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const [deviceCode, privateKeyPath] = process.argv.slice(2);
if (!deviceCode || !privateKeyPath) {
  console.error('Usage: node scripts/issue-license.cjs <DEVICE-CODE> <PRIVATE-KEY.pem>');
  process.exit(1);
}
const normalized = deviceCode.replace(/[^a-f0-9]/gi, '').toUpperCase();
if (!/^[A-F0-9]{32}$/.test(normalized)) {
  console.error('Invalid device code. Expected 32 hexadecimal characters.');
  process.exit(1);
}
const keyPath = path.resolve(privateKeyPath);
if (!fs.existsSync(keyPath)) {
  console.error('Private key file not found:', keyPath);
  process.exit(1);
}
const payload = {
  version: 1,
  licenseId: crypto.randomUUID(),
  deviceCode: normalized,
  edition: 'perpetual',
  issuedAt: new Date().toISOString(),
};
const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
const signature = crypto.sign('RSA-SHA256', Buffer.from(encodedPayload), fs.readFileSync(keyPath)).toString('base64url');
const serial = 'SGP1.' + encodedPayload + '.' + signature;
console.log('\nPermanent license serial:\n');
console.log(serial);
console.log('\nLicense ID:', payload.licenseId);
console.log('Device:', normalized);
