const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const panel = read('components/MoreOptionsPanel.tsx');
const panelStyles = read('constants/moreOptionsPanelStyles.ts');
const sale = read('features/invoices/sale/modals/AddInvoiceModal.tsx');
const purchase = read('features/invoices/purchase/modals/AddInvoiceModal.tsx');

/** The text between `<MoreOptionsPanel` and its closing tag. */
function panelBody(source) {
  const start = source.indexOf('<MoreOptionsPanel');
  assert.notEqual(start, -1, 'the panel is used');
  return source.slice(start, source.indexOf('</MoreOptionsPanel>', start));
}

test('the panel is one 44-point control, not a small chevron', () => {
  assert.match(panelStyles, /minHeight:\s*Math\.max\(ControlHeight\.input, 44\)/, 'the row meets the 44pt touch target');
  assert.match(panel, /accessibilityRole="button"/, 'it announces itself as a control');
  assert.match(panel, /accessibilityState=\{\{\s*expanded\s*\}\}/, 'its open/closed state is announced');
});

test('the panel never decides for itself whether it is open', () => {
  assert.match(panel, /expanded:\s*boolean/, 'the caller owns the state');
  assert.doesNotMatch(panel, /useState/, 'a panel holding a typed value must render open, and only the caller knows that');
});

test('a filled field is never hidden behind a closed panel', () => {
  for (const [name, source] of [['sale', sale], ['purchase', purchase]]) {
    assert.match(source, /const transportFilled = \[/, `${name}: counts the fields inside`);
    assert.match(source, /const showTransport = transportOpen \|\| transportFilled > 0/, `${name}: opens when one is set`);
    assert.match(source, /filledCount=\{transportFilled\}/, `${name}: tells the user how many are set`);
  }
});

test('both invoice dialogs move the same optional block behind the panel', () => {
  const saleBody = panelBody(sale);
  for (const label of ['Transport', 'Vehicle no.', 'E-Way bill no.', 'IRN']) {
    assert.match(saleBody, new RegExp(`label="${label}"`), `sale: ${label} sits inside the panel`);
  }
  const purchaseBody = panelBody(purchase);
  for (const label of ['Transporter name', 'Vehicle no.', 'E-way bill / GR No.', 'Supplier receipt \\(GRN\\)']) {
    assert.match(purchaseBody, new RegExp(`label="${label}"`), `purchase: ${label} sits inside the panel`);
  }
});

test('no required field is hidden behind the panel', () => {
  for (const [name, source] of [['sale', sale], ['purchase', purchase]]) {
    assert.doesNotMatch(panelBody(source), /required/, `${name}: a required field stays visible`);
  }
});
