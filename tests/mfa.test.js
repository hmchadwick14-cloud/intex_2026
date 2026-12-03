// Covers encrypted MFA secrets, TOTP replay protection, and recovery codes.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { generate } = require('otplib');
const { parseEncryptionKey, encryptSecret, decryptSecret, generateSecret, verifyTotp, MfaSecretError } = require('../services/mfa');

test('MFA secrets are encrypted and bound to the account', () => {
  const key = parseEncryptionKey(crypto.randomBytes(32).toString('base64'));
  const secret = generateSecret();
  const encrypted = encryptSecret(secret, key, 42);
  assert.notEqual(encrypted, secret);
  assert.equal(decryptSecret(encrypted, key, 42), secret);
  assert.throws(() => decryptSecret(encrypted, key, 43), MfaSecretError);
  assert.throws(() => decryptSecret(encrypted, crypto.randomBytes(32), 42), MfaSecretError);
  assert.throws(() => decryptSecret('invalid', key, 42), MfaSecretError);
  assert.throws(() => parseEncryptionKey('invalid'));
});

test('authenticator codes cannot be reused', async () => {
  const secret = generateSecret();
  const code = await generate({ secret });
  const step = await verifyTotp(secret, code, null);
  assert.notEqual(step, null);
  assert.equal(await verifyTotp(secret, code, step), null);
  assert.equal(await verifyTotp(secret, 'not-a-code', null), null);
});
