// Provides authentication application services.

const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Password helpers keep credential storage and verification consistent.
async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt}$${key.toString('hex')}`;
}

async function verifyPassword(password, hash) {
  const parts = typeof hash === 'string' ? hash.split('$') : [];
  const validFormat = parts.length === 3 && parts[0] === 'scrypt' &&
    /^[a-f0-9]{32}$/.test(parts[1]) && /^[a-f0-9]{128}$/.test(parts[2]);
  const salt = validFormat ? parts[1] : '00000000000000000000000000000000';
  const expected = validFormat ? Buffer.from(parts[2], 'hex') : Buffer.alloc(64);
  const actual = await scrypt(password, salt, 64);
  return validFormat && crypto.timingSafeEqual(actual, expected);
}

// Redirect and access helpers constrain navigation and protect privileged routes.
function safeNext(value) {
  return typeof value === 'string' && /^\/(?!\/)/.test(value) && !value.includes('\\')
    ? value : '/';
}

function requireUser(req, res, next) {
  if (req.user) return next();
  if (req.originalUrl.startsWith('/api/')) return res.status(401).json({ success: false, message: 'Please sign in.' });
  return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
}

function requireAdmin(req, res, next) {
  if (!req.user) return requireUser(req, res, next);
  if (!req.user.isAdmin) return res.status(403).send('Administrator access required.');
  next();
}

module.exports = { emailPattern, hashPassword, verifyPassword, safeNext, requireUser, requireAdmin };
