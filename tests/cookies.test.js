// Covers consent-cookie parsing, persistence, and secure-cookie behavior.

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCookie, cookieText } = require('../public/js/cookies');

test('cookies are matched by their full name', () => {
  assert.equal(parseCookie('old_cookie_notice=bad; cookie_notice=closed; a=b', 'cookie_notice'), 'closed');
  assert.equal(parseCookie('old_cookie_notice=bad', 'cookie_notice'), '');
  assert.equal(parseCookie('', 'cookie_notice'), '');
});

test('cookies have an expiry, path and SameSite, and are Secure on HTTPS', () => {
  assert.equal(cookieText('a', 'b', 1, false), 'a=b; Max-Age=86400; Path=/; SameSite=Lax');
  assert.equal(cookieText('a', 'b', 1, true), 'a=b; Max-Age=86400; Path=/; SameSite=Lax; Secure');
});
