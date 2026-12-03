// Defines HTTP endpoints for multi-factor authentication.

const express = require('express');
const QRCode = require('qrcode');
const { createInquiryRateLimiter } = require('../services/inquiryRateLimiter');
const {
  encryptSecret, decryptSecret, createRecoveryCodes, hashRecoveryCode, factorFingerprint,
  verifyTotp, generateSecret, generateURI
} = require('../services/mfa');

// Route registration groups the endpoints for this feature behind shared database access and middleware.
module.exports = function createMfaRoutes(db, key) {
  const router = express.Router();
  const attempts = new Map();
  const ipLimiter = createInquiryRateLimiter({ maxRequests: 30, windowMs: 10 * 60 * 1000 });

  router.use(async (req, res, next) => {
    const pending = req.session.mfaPending;
    if (!pending || Date.now() >= pending.expiresAt) {
      delete req.session.mfaPending;
      return res.redirect('/login');
    }
    const account = await db('user_account as u').join('staff_user as s', 's.userid', 'u.accountid')
      .select('u.accountid', 'u.useremail', 's.staffrole', 's.mfa_enabled')
      .where({ 'u.accountid': pending.accountId, 'u.accountisactive': true }).first();
    if (!account || (String(account.staffrole).toLowerCase() !== 'admin' && !account.mfa_enabled)) {
      delete req.session.mfaPending;
      return res.redirect('/login');
    }
    req.mfaAccount = account;
    next();
  });

  async function renderChallenge(req, res, error = null, status = 200) {
    const account = req.mfaAccount;
    const pending = req.session.mfaPending;
    if (!account.mfa_enabled && !pending.encryptedSecret) {
      pending.encryptedSecret = encryptSecret(generateSecret(), key, account.accountid);
    }
    const secret = account.mfa_enabled ? null : decryptSecret(pending.encryptedSecret, key, account.accountid);
    const uri = secret && generateURI({ issuer: 'SR&C', label: account.useremail, secret });
    const qrCode = uri && await QRCode.toDataURL(uri);
    return res.status(status).render('mfa', { error, secret, qrCode });
  }

  router.get('/', (req, res) => renderChallenge(req, res));
  router.post('/', ipLimiter, async (req, res, next) => {
    const account = req.mfaAccount;
    const accountId = account.accountid;
    const now = Date.now();
    for (const [id, record] of attempts) if (now >= record.resetAt) attempts.delete(id);
    const attempt = attempts.get(accountId);
    if (attempt && attempt.count >= 5) {
      res.set('Retry-After', String(Math.ceil((attempt.resetAt - now) / 1000)));
      return renderChallenge(req, res, 'Too many attempts. Try again later.', 429);
    }
    const record = attempt || { count: 0, resetAt: now + 10 * 60 * 1000 };
    record.count++;
    attempts.set(accountId, record);
    const token = typeof req.body.code === 'string' ? req.body.code.trim().toLowerCase() : '';
    const pending = req.session.mfaPending;
    const result = await db.transaction(async trx => {
      const staff = await trx('staff_user').where('userid', accountId).forUpdate().first();
      const user = await trx('user_account').where({ accountid: accountId, accountisactive: true }).first('accountid');
      if (!staff || !user || (String(staff.staffrole).toLowerCase() !== 'admin' && !staff.mfa_enabled)) return { expired: true };
      if (!staff.mfa_enabled) {
        if (!pending.encryptedSecret) return { expired: true };
        const secret = decryptSecret(pending.encryptedSecret, key, accountId);
        const step = await verifyTotp(secret, token, null);
        if (step === null) return { valid: false };
        const codes = createRecoveryCodes();
        await trx('staff_mfa_factor').insert({
          staff_user_id: accountId, encrypted_totp_secret: pending.encryptedSecret,
          verified_at: trx.fn.now(), updated_at: trx.fn.now(),
          recovery_codes_hash: JSON.stringify(codes.map(hashRecoveryCode)), last_totp_step: step
        }).onConflict('staff_user_id').merge();
        await trx('staff_user').where('userid', accountId).update({ mfa_enabled: true });
        return { valid: true, codes, fingerprint: factorFingerprint(pending.encryptedSecret) };
      }
      const factor = await trx('staff_mfa_factor').where('staff_user_id', accountId).forUpdate().first();
      if (!factor || !factor.encrypted_totp_secret || !factor.verified_at) {
        throw new Error('Enabled MFA account is missing its verified factor.');
      }
      if (/^[a-f0-9]{20}$/.test(token)) {
        const hashes = JSON.parse(factor.recovery_codes_hash || '[]');
        if (!Array.isArray(hashes) || hashes.some(hash => typeof hash !== 'string')) throw new Error('Invalid MFA recovery codes.');
        const hash = hashRecoveryCode(token);
        const index = hashes.indexOf(hash);
        if (index < 0) return { valid: false };
        hashes.splice(index, 1);
        await trx('staff_mfa_factor').where('staff_user_id', accountId)
          .update({ recovery_codes_hash: JSON.stringify(hashes), updated_at: trx.fn.now() });
        return { valid: true, fingerprint: factorFingerprint(factor.encrypted_totp_secret) };
      }
      const secret = decryptSecret(factor.encrypted_totp_secret, key, accountId);
      const step = await verifyTotp(secret, token, factor.last_totp_step);
      if (step === null) return { valid: false };
      await trx('staff_mfa_factor').where('staff_user_id', accountId).update({ last_totp_step: step });
      return { valid: true, fingerprint: factorFingerprint(factor.encrypted_totp_secret) };
    });
    if (result.expired) {
      delete req.session.mfaPending;
      return res.redirect('/login');
    }
    if (!result.valid) {
      return renderChallenge(req, res, 'Invalid or already used code. Try again.', 401);
    }
    attempts.delete(accountId);
    const destination = pending.next;
    req.session.regenerate(err => {
      if (err) return next(err);
      req.session.accountId = accountId;
      req.session.mfaFingerprint = result.fingerprint;
      if (result.codes) {
        req.session.recoveryCodes = result.codes;
        req.session.mfaNext = destination;
        return res.redirect('/mfa-recovery');
      }
      res.redirect(destination);
    });
  });
  return router;
};
