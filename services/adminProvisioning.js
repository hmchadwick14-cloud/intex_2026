// Provides adminprovisioning application services.

const { hashPassword } = require('./auth');

class AdminSetupError extends Error {}

// Provisioning validates setup details and creates the initial privileged account safely.
async function provisionAdmin(db, details) {
  const firstName = details.firstName.trim();
  const lastName = details.lastName.trim();
  const email = details.email.trim().toLowerCase();
  const country = details.country.trim();
  if (!firstName || !lastName || !country || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AdminSetupError('First name, last name, country, and a valid email are required.');
  }
  if (typeof details.password !== 'string' || details.password.length < 12 || details.password.length > 128) {
    throw new AdminSetupError('The password must contain 12 to 128 characters.');
  }

  const passwordHash = await hashPassword(details.password);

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
