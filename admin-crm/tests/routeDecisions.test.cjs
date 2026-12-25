const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const doc = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'ROUTE_DECISIONS.md'), 'utf8');

const UNREACHED_IN_FULL = [
  'sales-workflow',
  'sales-intelligence',
  'debit-notes',
  'mr-field',
  'retention-samples',
  'notifications',
  'production-plans',
  'drip-campaigns',
  'loyalty-schemes',
  'tally',
  'eway-bills',
  'logistics',
  'whatsapp-campaigns',
];

test('every module with no reached route has a decision', () => {
  for (const module of UNREACHED_IN_FULL) {
    assert.ok(doc.includes(`\`${module}\``), `${module} has no decision`);
  }
});

test('the rule asks about duplicates before it asks about screens', () => {
  const duplicate = doc.indexOf('already do this for the same document');
  const screen = doc.indexOf('Does a screen need it?');
  assert.ok(duplicate !== -1 && screen !== -1, 'the decision rule is missing a question');
  assert.ok(duplicate < screen, 'asking for screens first produces 275 screens instead of deletions');
});

test('the two monitoring endpoints are recorded as off-app, not as a gap', () => {
  assert.match(doc, /\/api\/client-errors/);
  assert.match(doc, /\/api\/csp-report/);
});

test('the debit-note duplicate is named with the evidence that decides it', () => {
  assert.match(doc, /`DebitNote`/);
  assert.match(doc, /nothing in the server creates one|no caller writes it/i);
  assert.match(doc, /gstReturnService/);
});

test('the debit-note decision is recorded as taken, and the code agrees', () => {
  assert.match(doc, /decided: deleted/i);
  const routeFile = path.join(__dirname, '..', '..', 'server', 'routes', 'finance', 'debitNotes.js');
  const modelFile = path.join(__dirname, '..', '..', 'server', 'models', 'DebitNote.js');
  assert.equal(fs.existsSync(routeFile), false, 'the legacy debit-note router is still on disk');
  assert.equal(fs.existsSync(modelFile), false, 'the legacy debit-note model is still on disk');
});
