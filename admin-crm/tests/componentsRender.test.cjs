const test = require('node:test');
const assert = require('node:assert/strict');
const { render, textOf, React } = require('./renderHarness.cjs');

const { AppText } = require('../.test-dist/components/AppText.js');
const { Money } = require('../.test-dist/components/Money.js');
const { EmptyState, Panel, MetricTile, StatusPill } = require('../.test-dist/components/WorkspacePrimitives.js');

const h = React.createElement;

test('AppText renders the text it is given', () => {
  const html = render(h(AppText, null, 'Shekhar Bandhu'));
  assert.equal(textOf(html), 'Shekhar Bandhu');
});

test('Money prints an amount with the Indian grouping a shopkeeper expects', () => {
  const html = render(h(Money, { value: 1250000 }));
  assert.match(textOf(html), /12,50,000/);
});

test('Money prints an em dash for a missing amount rather than NaN', () => {
  const html = render(h(Money, { value: null }));
  assert.doesNotMatch(textOf(html), /NaN/);
});

test('a negative amount keeps its sign on the left of the symbol', () => {
  const html = render(h(Money, { value: -4500, signed: true }));
  assert.match(textOf(html), /^-/);
});

test('EmptyState shows a heading and its message', () => {
  const html = render(h(EmptyState, { title: 'No invoices yet', message: 'Create the first one from Sales.' }));
  const text = textOf(html);
  assert.match(text, /No invoices yet/);
  assert.match(text, /Create the first one from Sales/);
});

test('Panel renders its title and its children', () => {
  const html = render(h(Panel, { title: 'Stock' }, h(AppText, null, 'body copy')));
  const text = textOf(html);
  assert.match(text, /Stock/);
  assert.match(text, /body copy/);
});

test('MetricTile prints the label and the figure it is given', () => {
  const html = render(h(MetricTile, { label: 'Outstanding', value: '₹1,20,000' }));
  const text = textOf(html);
  assert.match(text, /Outstanding/);
  assert.match(text, /₹1,20,000/);
});

test('a MetricTile that is still loading prints no figure at all', () => {
  // A statement that has not answered yet is not zero. The books screens used to pass
  // `0` through to the tile, and a finance page briefly stated a total it did not have.
  const html = render(h(MetricTile, { label: 'Income', value: '₹0.00', loading: true }));
  const text = textOf(html);
  assert.doesNotMatch(text, /0\.00/);
  assert.match(html, /Income: loading/);
});

test('StatusPill renders its label', () => {
  const html = render(h(StatusPill, { label: 'Paid', status: 'paid' }));
  assert.match(textOf(html), /Paid/);
});

const { InvoiceTotals } = require('../.test-dist/components/InvoiceTotals.js');
const { InlineAlert } = require('../.test-dist/components/InlineAlert.js');
const { FilterChip } = require('../.test-dist/components/FilterChip.js');
const { DataTable } = require('../.test-dist/components/DataTable.js');

test('InvoiceTotals prints every row and the total, in the order given', () => {
  const rows = [
    { label: 'Subtotal', value: 100000 },
    { label: 'GST 12%', value: 12000 },
  ];
  const html = render(h(InvoiceTotals, { rows, totalLabel: 'Grand total', totalValue: 112000 }));
  const text = textOf(html);
  assert.match(text, /Subtotal/);
  assert.match(text, /1,00,000/);
  assert.match(text, /GST 12%/);
  assert.match(text, /Grand total/);
  assert.match(text, /1,12,000/);
});

test('InlineAlert announces itself and offers the retry it was given', () => {
  const html = render(h(InlineAlert, { message: 'Could not reach the server', onRetry: () => {} }));
  assert.match(html, /role="alert"/);
  assert.match(textOf(html), /Could not reach the server/);
  assert.match(textOf(html), /Retry/);
});

test('a selected FilterChip still shows its label', () => {
  const html = render(h(FilterChip, { label: 'Paid', selected: true, onPress: () => {} }));
  assert.match(textOf(html), /Paid/);
});

test('DataTable prints a header cell and a row for every column and item', () => {
  const columns = [
    { key: 'name', title: 'Customer', flex: 2, render: item => h(AppText, null, item.name) },
    { key: 'amount', title: 'Amount', flex: 1, render: item => h(Money, { value: item.amount }) },
  ];
  const data = [{ id: '1', name: 'Ravi Traders', amount: 45000 }];
  const html = render(h(DataTable, { data, columns, keyExtractor: item => item.id }));
  const text = textOf(html);
  assert.match(text, /Customer/);
  assert.match(text, /Amount/);
  assert.match(text, /Ravi Traders/);
  assert.match(text, /45,000/);
});

test('an empty DataTable says so instead of rendering nothing', () => {
  const columns = [{ key: 'name', title: 'Customer', render: item => h(AppText, null, item.name) }];
  const html = render(h(DataTable, { data: [], columns, keyExtractor: item => item.id }));
  assert.ok(textOf(html).trim().length > 0, 'an empty table should still render its empty state');
});
