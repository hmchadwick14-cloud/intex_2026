const crypto = require('node:crypto');
const { generateSecret, generateURI, verify } = require('otplib');

function parseEncryptionKey(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(value)) {
    throw new Error('Set MFA_ENCRYPTION_KEY to a base64-encoded 32-byte key.');
  }
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32 || key.toString('base64') !== value) {
    throw new Error('Set MFA_ENCRYPTION_KEY to a base64-encoded 32-byte key.');
  }
  return key;
}

function encryptSecret(secret, key, accountId) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(String(accountId)));
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map(part => part.toString('base64')).join('.');
}

function decryptSecret(value, key, accountId) {
  const parts = typeof value === 'string' ? value.split('.') : [];
  if (parts.length !== 3) throw new Error('Invalid encrypted MFA secret.');
  const [iv, tag, encrypted] = parts.map(part => Buffer.from(part, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(String(accountId)));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

function createRecoveryCodes() {
  return Array.from({ length: 10 }, () => crypto.randomBytes(10).toString('hex'));
}

function hashRecoveryCode(code) {
  return crypto.createHash('sha256').update(code).digest('hex');
}

function factorFingerprint(encryptedSecret) {
  return crypto.createHash('sha256').update(encryptedSecret).digest('hex');
}

async function verifyTotp(secret, token, lastStep) {
  if (!/^\d{6}$/.test(token)) return null;
  const result = await verify({ secret, token, epochTolerance: 30 });
  return result.valid && (lastStep == null || result.timeStep > Number(lastStep)) ? result.timeStep : null;
}

module.exports = {
  parseEncryptionKey, encryptSecret, decryptSecret, createRecoveryCodes,
  hashRecoveryCode, factorFingerprint, verifyTotp, generateSecret, generateURI
};
