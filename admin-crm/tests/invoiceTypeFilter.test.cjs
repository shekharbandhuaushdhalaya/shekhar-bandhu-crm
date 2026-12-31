const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const screen = read('app/invoices/sale.tsx');

test('the sale invoice list asks for every invoice type, not one of them', () => {
  assert.equal(/modeFilter\s*=\s*'regular'/.test(screen), false,
    'a pinned mode hides every invoice raised from a challan, which inherits the challan’s pakka mode');
  assert.match(screen, /useListState\('sales_invoice_type', 'all'\)/,
    'the type filter starts at all, and remembers what the reader picked');
});

test('every type the API accepts is offered in the dropdown', () => {
  for (const mode of ['all', 'regular', 'pakka', 'cash', 'non_gst']) {
    assert.match(screen, new RegExp(`id: '${mode}'`), `${mode} must be selectable`);
  }
  assert.match(screen, /accessibilityLabel="Filter invoices by type"/, 'the dropdown is named for a screen reader');
});
