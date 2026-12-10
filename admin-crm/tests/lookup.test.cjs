const test = require('node:test');
const assert = require('node:assert/strict');

const {
  bankNameFromIfscPrefix,
  isCompleteIfsc,
  isCompletePincode,
  lookupIfsc,
  lookupPincode,
} = require('../.test-dist/utils/lookup.js');

const respond = (body, ok = true) => ({
  ok,
  status: ok ? 200 : 404,
  json: async () => body,
});

test.afterEach(() => {
  global.fetch = undefined;
});

test('validates PIN and IFSC shapes before any network call', async () => {
  assert.equal(isCompletePincode(' 411001 '), true);
  assert.equal(isCompletePincode('41100'), false);
  assert.equal(isCompletePincode('41100A'), false);
  assert.equal(isCompleteIfsc('hdfc0001234'), true);
  assert.equal(isCompleteIfsc('HDFC1001234'), false);
});

test('resolves a PIN to the district and state', async () => {
  global.fetch = async () => respond([{ Status: 'Success', PostOffice: [{ District: 'Pune', State: 'Maharashtra' }] }]);

  assert.deepEqual(await lookupPincode('411001'), { city: 'Pune', state: 'Maharashtra' });
});

test('falls back to the post office name when no district is published', async () => {
  global.fetch = async () => respond([{ Status: 'Success', PostOffice: [{ Name: 'Kothrud', State: '' }] }]);

  assert.deepEqual(await lookupPincode('411038'), { city: 'Kothrud', state: 'Maharashtra' });
});

test('returns null instead of throwing when the PIN service fails', async () => {
  global.fetch = async () => respond([{ Status: 'Error', PostOffice: null }]);
  assert.equal(await lookupPincode('411001'), null);

  global.fetch = async () => { throw new Error('offline'); };
  assert.equal(await lookupPincode('411001'), null);
});

test('does not call the network for an incomplete PIN', async () => {
  let calls = 0;
  global.fetch = async () => { calls += 1; return respond([]); };

  assert.equal(await lookupPincode('4110'), null);
  assert.equal(calls, 0);
});

test('resolves an IFSC to bank and branch', async () => {
  global.fetch = async () => respond({ BANK: 'HDFC Bank', BRANCH: 'Kothrud' });

  assert.deepEqual(await lookupIfsc('hdfc0001234'), { bankName: 'HDFC Bank', branch: 'Kothrud' });
});

test('guesses the bank from the IFSC prefix when the service is down', async () => {
  global.fetch = async () => respond({}, false);

  assert.deepEqual(await lookupIfsc('SBIN0001234'), { bankName: 'State Bank of India', branch: '' });
  assert.equal(bankNameFromIfscPrefix('ZZZZ0001234'), '');
});
