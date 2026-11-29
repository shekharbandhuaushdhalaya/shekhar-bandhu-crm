const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getStateStrWithCode,
  validateGstinWithState,
  formatPhoneWithCountryCode,
  toTitleCase
} = require('../.test-dist/gst.js');

test('GSTIN validation allows an empty GSTIN for unregistered parties', () => {
  assert.deepEqual(validateGstinWithState('  '), { valid: true });
});

test('GSTIN validation accepts a valid Uttar Pradesh GSTIN and state alias', () => {
  const result = validateGstinWithState('09AAAAA1111A1Z1', 'UP');
  assert.equal(result.valid, true);
  assert.equal(result.stateCode, '09');
  assert.equal(result.expectedState, 'Uttar Pradesh');
});

test('GSTIN validation rejects malformed values and unknown state codes', () => {
  assert.equal(validateGstinWithState('not-a-gstin').valid, false);
  assert.equal(validateGstinWithState('00AAAAA1111A1Z1').valid, false);
});

test('GSTIN validation rejects a mismatch with the selected state', () => {
  const result = validateGstinWithState('09AAAAA1111A1Z1', 'Maharashtra');
  assert.equal(result.valid, false);
  assert.equal(result.stateCode, '09');
  assert.equal(result.expectedState, 'Uttar Pradesh');
});

test('state display resolves common Uttar Pradesh aliases and known codes', () => {
  assert.equal(getStateStrWithCode('up'), 'Uttar Pradesh (09)');
  assert.equal(getStateStrWithCode('Maharashtra'), 'Maharashtra (27)');
  assert.equal(getStateStrWithCode('Unknown State'), 'Unknown State');
});

test('phone formatting handles ten-digit and country-prefixed Indian numbers', () => {
  assert.equal(formatPhoneWithCountryCode('98765-43210'), '+91 98765 43210');
  assert.equal(formatPhoneWithCountryCode('919876543210'), '+91 98765 43210');
  assert.equal(formatPhoneWithCountryCode(''), '—');
});

test('title case normalizes whitespace and underscores', () => {
  assert.equal(toTitleCase('  shekhar_bandhu   crm '), 'Shekhar Bandhu Crm');
  assert.equal(toTitleCase(null), '');
});
