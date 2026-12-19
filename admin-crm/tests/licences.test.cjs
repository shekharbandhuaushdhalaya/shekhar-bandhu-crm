const test = require('node:test');
const assert = require('node:assert/strict');
const {
  standingLabel,
  standingSentence,
  summarise,
  licenceTypeLabel,
} = require('../.test-dist/constants/licences.js');

const licence = (overrides) => ({
  _id: overrides._id || 'x',
  licenseNo: 'AY/25D/1',
  title: 'Manufacturing licence',
  licenseType: 'Ayush_Form_25D',
  issuingAuthority: 'SLA',
  state: 'UP',
  issuedDate: '2025-01-01T00:00:00.000Z',
  expiryDate: '2027-01-01T00:00:00.000Z',
  status: 'valid',
  renewalAppliedDate: null,
  notes: '',
  ...overrides,
});

const TODAY = new Date('2026-06-01T00:00:00Z');
const days = (n) => new Date(TODAY.getTime() + n * 86400000).toISOString();

test('a licence reads in one sentence a person can act on', () => {
  assert.equal(standingSentence('valid', days(200), TODAY), 'Valid for 200 more days');
  assert.equal(standingSentence('expiring_soon', days(5), TODAY), 'Expires in 5 days');
  assert.equal(standingSentence('expired', days(-3), TODAY), 'Expired 3 days ago');
  assert.equal(standingSentence('expiring_soon', days(0), TODAY), 'Expires today');
  assert.equal(standingSentence('expired', days(-1), TODAY), 'Expired 1 day ago');
});

test('a missing expiry says so instead of claiming the licence is fine', () => {
  assert.equal(standingSentence('valid', 'not a date', TODAY), 'Expiry date is missing');
});

test('standing labels are the words the badge shows', () => {
  assert.equal(standingLabel('expired'), 'Expired');
  assert.equal(standingLabel('expiring_soon'), 'Expiring soon');
  assert.equal(standingLabel('valid'), 'Valid');
  assert.equal(standingLabel('something_new'), 'Valid');
});

test('the register orders by urgency: expired, then soonest expiry', () => {
  const summary = summarise([
    licence({ _id: 'valid-late', status: 'valid', expiryDate: days(400) }),
    licence({ _id: 'expired', status: 'expired', expiryDate: days(-10) }),
    licence({ _id: 'soon', status: 'expiring_soon', expiryDate: days(20) }),
    licence({ _id: 'valid-soon', status: 'valid', expiryDate: days(90) }),
  ]);
  assert.deepEqual(summary.ordered.map((row) => row._id), ['expired', 'soon', 'valid-soon', 'valid-late']);
  assert.equal(summary.total, 4);
  assert.equal(summary.expired, 1);
  assert.equal(summary.expiringSoon, 1);
});

test('an empty register summarises to zero rather than throwing', () => {
  assert.deepEqual(summarise([]), { total: 0, expired: 0, expiringSoon: 0, ordered: [] });
});

test('an unknown licence type falls back to the stored value instead of blank', () => {
  assert.equal(licenceTypeLabel('Ayush_Form_25D'), 'AYUSH Form 25-D (manufacture)');
  assert.equal(licenceTypeLabel('Some_Future_Form'), 'Some_Future_Form');
});
