const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { withdrawalCopy } = require('../.test-dist/constants/consents.js');

const root = path.join(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const panel = read('features/doctors/DoctorConsentPanel.tsx');

test('the withdrawal confirmation names what stops', () => {
  const copy = withdrawalCopy('WhatsApp');
  assert.match(copy.title, /WhatsApp/);
  assert.match(copy.description, /stop from now on/);
});

test('and what is kept, and why keeping it is the point', () => {
  const copy = withdrawalCopy('SMS');
  assert.match(copy.description, /stays/);
  assert.match(copy.description, /proof that the messages already sent were allowed/);
  assert.match(copy.description, /wording, the date and who recorded it/);
});

test('the copy separates marketing from service messages, which withdrawal does not touch', () => {
  const copy = withdrawalCopy('WhatsApp');
  assert.match(copy.description, /visit that already happened, or samples already handed over, are separate/);
});

test('it never promises that the consent record itself is deleted', () => {
  const copy = withdrawalCopy('WhatsApp');
  assert.doesNotMatch(copy.description, /\b(delete|deleted|erase|erased)\b/);
});

test('the Withdraw control asks before it acts', () => {
  assert.match(panel, /onPress=\{\(\) => setWithdrawing\(key\)\}/, 'the button opens the confirmation');
  assert.doesNotMatch(panel, /onPress=\{\(\) => save\(key, 'withdrawn'\)\}/, 'it does not withdraw on one tap');
  assert.match(panel, /await save\(withdrawing, 'withdrawn'\)/, 'the confirmation performs the withdrawal');
  assert.match(panel, /destructive/, 'the confirmation reads as a destructive action');
});

test('the toast repeats that the agreement is kept, so the last thing read is also true', () => {
  assert.match(panel, /The agreement itself is kept as evidence/);
});

test('the server records the same two facts in the audit trail', (t) => {
  const route = path.join(root, '..', 'server', 'routes', 'crm', 'consents.js');
  if (!fs.existsSync(route)) {
    t.skip('server tree not checked out beside the client');
    return;
  }
  const source = fs.readFileSync(route, 'utf8');
  assert.match(source, /kept as evidence/, 'the entry says the record is kept');
  assert.match(source, /purposes/, 'the entry names which purpose was withdrawn');
  assert.match(source, /withdrawnAt: withdrawn/, 'the entry carries the moment, not just a status');
});
