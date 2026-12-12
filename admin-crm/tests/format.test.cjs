const test = require('node:test');
const assert = require('node:assert/strict');
const {
  formatDate,
  formatDateTime,
  formatMoney,
  formatMoneyAuto,
  formatNumber,
  formatPercent,
  formatQty,
  formatTime,
} = require('../.test-dist/utils/format.js');

test('money uses Indian digit grouping with two decimals by default', () => {
  assert.equal(formatMoney(1234.5), '₹1,234.50');
  assert.equal(formatMoney(1234567.891), '₹12,34,567.89');
  assert.equal(formatMoney(-250), '-₹250.00');
});

test('money options widen or narrow the decimals deliberately', () => {
  assert.equal(formatMoney(10.1234, { minDecimals: 2, maxDecimals: 3 }), '₹10.123');
  assert.equal(formatMoney(10, { maxDecimals: 3 }), '₹10.00');
  assert.equal(formatMoney(10, { minDecimals: 0, maxDecimals: 0 }), '₹10');
  assert.equal(formatMoneyAuto(1234.5), '₹1,234.5');
  assert.equal(formatMoneyAuto(0), '₹0');
});

test('missing values render an em dash rather than NaN', () => {
  assert.equal(formatMoney(undefined), '—');
  assert.equal(formatMoney(null), '—');
  assert.equal(formatMoney(Number.NaN), '—');
  assert.equal(formatNumber(null), '—');
  assert.equal(formatDate(null), '—');
  assert.equal(formatDate('not-a-date'), '—');
});

test('counts use the same grouping without a currency symbol', () => {
  assert.equal(formatNumber(1234567), '12,34,567');
  assert.equal(formatNumber(1234.5678, { maxDecimals: 2 }), '1,234.57');
  assert.equal(formatQty(120, 'Pcs'), '120 Pcs');
  assert.equal(formatQty(120), '120');
  assert.equal(formatPercent(12.34), '12.3%');
});

test('date styles map to the forms the screens actually need', () => {
  const day = new Date(2026, 11, 10, 14, 5);
  assert.equal(formatDate(day), '10/12/2026');
  assert.equal(formatDate(day, 'day'), '10 Dec 2026');
  assert.equal(formatDate(day, 'dayNumeric'), '10 Dec 2026');
  assert.equal(formatDate(day, 'long'), '10 December 2026');
  assert.equal(formatDate(day, 'shortDay'), '10 Dec');
  assert.equal(formatDate(day, 'monthYear'), 'Dec 2026');
  assert.equal(formatDate(day, 'time'), '02:05 pm');
  assert.equal(formatDateTime(day), '10 Dec 2026, 02:05 pm');
  assert.equal(formatTime(day), '02:05 pm');
});

test('printed money is grouped exactly like the screens', () => {
  // Print tables drop the symbol but keep the grouping, so paper and screen agree.
  assert.equal(formatMoney(12345.5, { symbol: '' }), '12,345.50');
  assert.equal(formatMoney(-1234.5, { symbol: '' }), '-1,234.50');
  const printSources = [
    '../features/quotations/printQuotation.ts',
    '../screens/ReportsScreen.tsx',
    '../screens/CreditNotesScreen.tsx',
  ];
  for (const relative of printSources) {
    const source = require('node:fs').readFileSync(require('node:path').join(__dirname, relative), 'utf8');
    assert.doesNotMatch(source, /\.toFixed\(2\)/, `${relative} still formats money with toFixed`);
  }
});
