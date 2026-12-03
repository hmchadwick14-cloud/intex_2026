// Covers locking behavior that serializes concurrent publish and restore operations.

const test = require('node:test');
const assert = require('node:assert/strict');
const content = require('../services/pageContentService');

function mockDatabase() {
  const calls = [];
  const trx = table => {
    calls.push(`query:${table}`);
    const query = {
      where() { return this; },
      whereIn() { return this; },
      whereNotNull() { return this; },
      forUpdate() { calls.push(`row-lock:${table}`); return this; },
      first() { calls.push(`read:${table}`); return Promise.resolve(null); },
      then(resolve, reject) { return Promise.resolve([]).then(resolve, reject); }
    };
    return query;
  };
  trx.raw = async (_sql, [lockName]) => { calls.push(`advisory-lock:${lockName}`); };
  trx.fn = { now: () => new Date() };
  return { calls, transaction: callback => callback(trx) };
}

test('site content publishes and restores acquire the shared transaction lock before row access', async () => {
  const operations = [
    db => content.publishDrafts(db, 1, 'home'),
    db => content.publishDraftItem(db, 1, 'shared', 'header.brand.short'),
    db => content.restoreVersion(db, 1, '1')
  ];

  for (const operation of operations) {
    const db = mockDatabase();
    await operation(db);
    assert.equal(db.calls[0], 'advisory-lock:site-content-published-content');
    assert.ok(db.calls[1].startsWith('query:') || db.calls[1].startsWith('advisory-lock:'));
  }
});
