const { promisify } = require('node:util');
const { randomBytes, scrypt: scryptCallback } = require('node:crypto');

const scrypt = promisify(scryptCallback);

class AdminSetupError extends Error {}

async function provisionAdmin(db, details) {
  const firstName = details.firstName.trim();
  const lastName = details.lastName.trim();
  const email = details.email.trim().toLowerCase();
  const country = details.country.trim();
  if (!firstName || !lastName || !country || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AdminSetupError('First name, last name, country, and a valid email are required.');
  }
  if (typeof details.password !== 'string' || details.password.length < 12) {
    throw new AdminSetupError('The password must contain at least 12 characters.');
  }

  const salt = randomBytes(16);
  const hash = await scrypt(details.password, salt, 64);
  const passwordHash = `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;

  return db.transaction(async trx => {
    const existing = await trx('user_account').whereRaw('lower(useremail) = ?', [email]).first('accountid');
    if (existing) throw new AdminSetupError('An account with this email already exists; it was not changed.');
    const [account] = await trx('user_account').insert({
      userfirstname: firstName,
      userlastname: lastName,
      useremail: email,
      passwordhash: passwordHash,
      country
    }).returning('accountid');
    await trx('staff_user').insert({ userid: account.accountid, staffrole: 'admin' });
    return account.accountid;
  });
}

module.exports = { provisionAdmin, AdminSetupError };
