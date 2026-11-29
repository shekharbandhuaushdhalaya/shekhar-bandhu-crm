const test = require('node:test');
const assert = require('node:assert/strict');
const { shortenPartyName } = require('../.test-dist/string.js');

test('shortens common company suffixes for mobile display', () => {
  assert.equal(shortenPartyName('Acme Pvt Ltd'), 'Acme...');
});

test('preserves the original party name for non-mobile display', () => {
  const name = 'Shekhar Bandhu Healthcare Private Limited';
  assert.equal(shortenPartyName(name, false), name);
});

test('returns a fallback for an empty party name', () => {
  assert.equal(shortenPartyName(''), 'N/A');
});
