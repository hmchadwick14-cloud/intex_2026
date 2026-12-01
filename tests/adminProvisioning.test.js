const test = require('node:test');
const assert = require('node:assert/strict');
const { scryptSync } = require('node:crypto');
const { provisionAdmin } = require('../services/adminProvisioning');

const details = { firstName: 'Demo', lastName: 'Admin', email: 'demo@example.test', country: 'Example', password: 'a suitable passphrase' };

function fakeDatabase(existing = false) {
  const writes = [];
  const trx = table => ({
    whereRaw() { return this; },
    async first() { return existing ? { accountid: 5 } : undefined; },
    insert(value) {
      writes.push({ table, value });
      return table === 'user_account' ? { returning: async () => [{ accountid: 7 }] } : Promise.resolve();
    }
  });
  return { writes, transaction: callback => callback(trx) };
}

test('creates a new staff admin with a salted password hash', async () => {
  const db = fakeDatabase();
  assert.equal(await provisionAdmin(db, details), 7);
  const [account, staff] = db.writes;
  const [algorithm, salt, hash] = account.value.passwordhash.split('$');
  assert.equal(algorithm, 'scrypt');
  assert.equal(scryptSync(details.password, Buffer.from(salt, 'base64'), 64).toString('base64'), hash);
  assert.deepEqual(staff.value, { userid: 7, staffrole: 'admin' });
});

test('does not overwrite an existing account or accept a short password', async () => {
  const db = fakeDatabase(true);
  await assert.rejects(provisionAdmin(db, details), /already exists/);
  assert.deepEqual(db.writes, []);
  await assert.rejects(provisionAdmin(db, { ...details, password: 'short' }), /at least 12/);
});
