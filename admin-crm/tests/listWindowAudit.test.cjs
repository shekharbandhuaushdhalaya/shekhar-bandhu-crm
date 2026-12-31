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

/** Files the document still calls unbounded. Each must still be flagged, or the document is stale. */
function unboundedRows() {
  const start = doc.indexOf('## Unbounded');
  const end = doc.indexOf('## Bounded');
  return [...doc.slice(start, end).matchAll(/^\| `admin-crm\/([^`]+)`/gm)].map((match) => match[1]);
}

test('a row that was fixed is removed, not left claiming to be unbounded', () => {
  const flagged = new Set(audit().map((entry) => entry.file.replace('admin-crm/', '')));
  assert.deepEqual(unboundedRows().filter((file) => !flagged.has(file)), []);
});

test('every flagged file carries a verdict, either unbounded or bounded', () => {
  const verdicts = new Set([...doc.matchAll(/^\| `admin-crm\/([^`]+)`/gm)].map((match) => match[1]));
  const unjudged = audit().map((entry) => entry.file.replace('admin-crm/', '')).filter((file) => !verdicts.has(file));
  assert.deepEqual(unjudged, [], 'a flagged file must be ruled unbounded or bounded, not left out');
});

test('the stocktakes screen asks for a page instead of the whole register', () => {
  const source = fs.readFileSync(path.join(root, 'screens', 'integrated', 'RouteScreen_stocktakes.tsx'), 'utf8');
  assert.match(source, /page: 1, limit: 50/);
});

test('the payment picker asks for a page instead of the whole party master', () => {
  const source = fs.readFileSync(path.join(root, 'features', 'payments', 'PaymentModals.tsx'), 'utf8');
  assert.doesNotMatch(source, /api\.getCustomers\(\)/, 'no unfiltered customer read');
  assert.doesNotMatch(source, /api\.getVendors\(\)/, 'no unfiltered vendor read');
  assert.match(source, /getCustomers\(partySearch, 'all', 1, PARTY_PAGE_SIZE\)/, 'page and limit travel with the search');
  assert.match(source, /getVendors\(partySearch, 1, PARTY_PAGE_SIZE\)/);
});

test('the marketing tab pages its table and takes its tiles from the server', () => {
  const screen = fs.readFileSync(path.join(root, 'app', 'index.tsx'), 'utf8');
  assert.doesNotMatch(screen, /api\.getCampaigns\(\)/, 'no unfiltered campaign read');
  assert.match(screen, /getCampaigns\(undefined, undefined, undefined, 1, CAMPAIGN_PAGE_SIZE\)/);
  const tab = fs.readFileSync(path.join(root, 'features', 'dashboard', 'DashboardMarketingAnalyticsTab.tsx'), 'utf8');
  assert.doesNotMatch(tab, /campaigns\.reduce\(/, 'a tile summed from the page reports the page, not the firm');
});

test('a window argument is recognised, a bare call is not', () => {
  assert.equal(isWindowed(''), false);
  assert.equal(isWindowed("'gstr1', month, year"), false);
  assert.equal(isWindowed('1, 50'), true);
  assert.equal(isWindowed('undefined, undefined, 1, 50'), true);
  assert.equal(isWindowed('{ status }'), false, 'a status filter narrows the rows, it does not bound them');
});
