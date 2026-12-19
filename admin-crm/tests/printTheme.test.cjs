const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const { buildPrintDocument, openPrintDocument } = require('../.test-dist/utils/printTheme.js');
const { withPrintContentSecurityPolicy } = require('../.test-dist/utils/printHtmlSecurity.js');

// Every surface that hands a document to the printer. A new one belongs on this list.
const PRINT_SURFACES = [
  'utils/printInvoiceTemplate.ts',
  'features/quotations/printQuotation.ts',
  'features/inventories/printTransferChallan.ts',
  'features/reports/useReportsWorkspace.tsx',
  'features/manufacturing/modals/BMRReportModal.tsx',
  'features/manufacturing/modals/CoAModal.tsx',
  'features/parties/vendors/modals/VendorLedgerModal.tsx',
  'features/parties/customers/modals/CustomerLedgerModal.tsx',
  'screens/integrated/RouteScreen_credit-notes.tsx',
  'app/pack-serialisation/index.tsx',
];

test('buildPrintDocument produces one complete document and escapes the title', () => {
  const html = buildPrintDocument({
    title: 'Invoice <script>alert(1)</script>',
    css: '.row { display: flex; }',
    body: '<p>body</p>',
  });

  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<html lang="en">/);
  assert.equal(html.match(/<head>/g).length, 1);
  assert.equal(html.match(/<meta charset="UTF-8" \/>/g).length, 1);
  assert.match(html, /<title>Invoice &lt;script&gt;alert\(1\)&lt;\/script&gt;<\/title>/);
  assert.doesNotMatch(html, /<title>[^<]*<script>/);
  assert.match(html, /\.row \{ display: flex; \}/);
  assert.match(html, /<p>body<\/p>/);
});

test('the page size is opt-in, so portrait documents carry no @page rule', () => {
  const portrait = buildPrintDocument({ title: 't', body: '' });
  assert.doesNotMatch(portrait, /@page/);

  const landscape = buildPrintDocument({ title: 't', body: '', page: 'A4 landscape' });
  assert.match(landscape, /@page \{ size: A4 landscape; margin: 0; \}/);
});

test('the palette defines every custom property the templates reference', () => {
  const theme = read('utils/printTheme.ts');
  const defined = new Set(
    [...theme.matchAll(/^ {2}(\w+):/gm)].map(([, key]) => `--${key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}`)
  );

  const used = new Map();
  for (const file of PRINT_SURFACES) {
    for (const [, name] of read(file).matchAll(/var\((--[a-z0-9-]+)\)/g)) {
      if (!used.has(name)) used.set(name, file);
    }
  }

  assert.ok(used.size > 10, 'the templates should read the palette rather than literals');
  assert.deepEqual(
    [...used].filter(([name]) => !defined.has(name)),
    [],
    'every var(--token) must exist in PRINT_INK'
  );
});

test('no print template writes its own document shell', () => {
  for (const file of PRINT_SURFACES) {
    assert.doesNotMatch(read(file), /<!DOCTYPE/i, `${file} should call buildPrintDocument`);
  }
});

test('no print template carries an inline print script the CSP would block', () => {
  for (const file of PRINT_SURFACES) {
    assert.doesNotMatch(read(file), /<script[\s>]/i, `${file} should print through openPrintDocument`);
  }
});

test('no print template writes into a window itself, so every one triggers the print dialog', () => {
  // A surface that writes its own HTML into a pre-opened window skips the image wait and the
  // print() call, so the operator gets a tab and no dialog. Only the renderer writes.
  const surfaces = PRINT_SURFACES.filter(file => !file.endsWith('useReportsWorkspace.tsx'));
  for (const file of surfaces) {
    assert.doesNotMatch(read(file), /document\.write/, `${file} should print through renderPrintDocument`);
  }
  assert.match(read('utils/printTheme.ts'), /export function renderPrintDocument/);
  assert.match(read('utils/printTheme.ts'), /win\.print\(\)/);
});

test('a built document survives the CSP wrapper with a single policy', () => {
  const secured = withPrintContentSecurityPolicy(buildPrintDocument({ title: 't', body: '<p>x</p>' }));
  assert.equal(secured.match(/content-security-policy/gi).length, 1);
  assert.match(secured, /default-src 'none'/);
});

test('openPrintDocument is a no-op without a window', () => {
  assert.equal(openPrintDocument('<html></html>'), null);
});
