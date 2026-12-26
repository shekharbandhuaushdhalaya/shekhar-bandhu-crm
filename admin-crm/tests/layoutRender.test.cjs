const test = require('node:test');
const assert = require('node:assert/strict');
const { render, textOf, React } = require('./renderHarness.cjs');

const h = React.createElement;
const { PageHeader } = require('../.test-dist/components/PageHeader.js');
const { ListRow } = require('../.test-dist/components/ListRow.js');
const { DetailItem } = require('../.test-dist/components/DetailItem.js');

test('PageHeader shows the title and the actions it was given', () => {
  const html = render(h(PageHeader, {
    title: 'Invoices',
    showTitle: true,
    subtitle: 'Six open',
    actions: [{ label: 'New invoice', onPress: () => {} }],
  }));
  const text = textOf(html);
  assert.match(text, /Invoices/);
  assert.match(text, /Six open/);
  assert.match(text, /New invoice/);
});

test('ListRow prints its title, meta and detail', () => {
  const html = render(h(ListRow, { title: 'Ravi Traders', meta: 'INV-1042', detail: '₹45,000 due' }));
  const text = textOf(html);
  assert.match(text, /Ravi Traders/);
  assert.match(text, /INV-1042/);
  assert.match(text, /45,000 due/);
});

test('DetailItem prints its label, its value and its caption', () => {
  const html = render(h(DetailItem, { label: 'GSTIN', icon: 'card-outline', caption: 'Verified' }, '29ABCDE1234F1Z5'));
  const text = textOf(html);
  assert.match(text, /GSTIN/);
  assert.match(text, /29ABCDE1234F1Z5/);
  assert.match(text, /Verified/);
});
