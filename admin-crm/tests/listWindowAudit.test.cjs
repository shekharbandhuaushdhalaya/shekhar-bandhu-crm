const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const { audit, isWindowed } = require(path.join(root, 'scripts', 'list-window-audit.cjs'));

const doc = fs.readFileSync(path.join(root, '..', 'docs', 'LIST_WINDOW_AUDIT.md'), 'utf8');

test('every flagged read is named in the audit document', () => {
  const missing = audit()
    .map((entry) => entry.file)
    .filter((file) => !doc.includes(file));
  assert.deepEqual(missing, [], 'add each new file to docs/LIST_WINDOW_AUDIT.md with a verdict');
});

test('the payment picker asks for a page instead of the whole party master', () => {
  const source = fs.readFileSync(path.join(root, 'features', 'payments', 'PaymentModals.tsx'), 'utf8');
  assert.doesNotMatch(source, /api\.getCustomers\(\)/, 'no unfiltered customer read');
  assert.doesNotMatch(source, /api\.getVendors\(\)/, 'no unfiltered vendor read');
  assert.match(source, /getCustomers\(partySearch, 'all', 1, PARTY_PAGE_SIZE\)/, 'page and limit travel with the search');
  assert.match(source, /getVendors\(partySearch, 1, PARTY_PAGE_SIZE\)/);
});

test('a window argument is recognised, a bare call is not', () => {
  assert.equal(isWindowed(''), false);
  assert.equal(isWindowed("'gstr1', month, year"), false);
  assert.equal(isWindowed('1, 50'), true);
  assert.equal(isWindowed('undefined, undefined, 1, 50'), true);
  assert.equal(isWindowed('{ status }'), false, 'a status filter narrows the rows, it does not bound them');
});
