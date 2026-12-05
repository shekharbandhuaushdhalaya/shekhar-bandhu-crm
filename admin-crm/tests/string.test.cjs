const test = require('node:test');
const assert = require('node:assert/strict');
const { shortenPartyName } = require('../.test-dist/utils/string.js');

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

test('removes additional legal and business suffixes on mobile', () => {
  assert.equal(shortenPartyName('Northwind Healthcare'), 'Northwind...');
  assert.equal(shortenPartyName('Northwind Industries'), 'Northwind...');
  assert.equal(shortenPartyName('Northwind Solutions'), 'Northwind...');
});

test('keeps an already concise party name unchanged', () => {
  assert.equal(shortenPartyName('Northwind'), 'Northwind');
});

test('shortens long names without removable suffixes to a readable prefix', () => {
  assert.equal(shortenPartyName('Northwind Global Trading House'), 'Northwind Global...');
});
