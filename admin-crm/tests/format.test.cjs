const test = require('node:test');
const assert = require('node:assert/strict');
const {
  formatDate,
  formatDateTime,
  formatCompact,
  formatCoordinate,
  formatMoney,
  fromMinor,
  formatMoneyAuto,
  formatMoneyCompact,
  formatNumber,
  formatPercent,
  formatCount,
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

test('a count beside a noun agrees with it', () => {
  assert.equal(formatCount(1, 'item'), '1 item');
  assert.equal(formatCount(0, 'item'), '0 items');
  assert.equal(formatCount(1234, 'item'), '1,234 items');
  assert.equal(formatCount(2, 'batch', 'batches'), '2 batches');
});

test('compact labels keep the Indian scale for axis and chips', () => {
  assert.equal(formatCompact(850), '850');
  assert.equal(formatCompact(1234), '1.2k');
  assert.equal(formatCompact(12000), '12k');
  assert.equal(formatCompact(340000), '3.4L');
  assert.equal(formatCompact(12345678), '1.2Cr');
  assert.equal(formatCompact(-1500), '-1.5k');
  assert.equal(formatCompact(null), '—');
  assert.equal(formatMoneyCompact(340000), '₹3.4L');
  assert.equal(formatMoneyCompact(-1500), '-₹1.5k');
  assert.equal(formatMoneyCompact(0), '₹0');
  assert.equal(formatMoneyCompact(undefined), '—');
});

test('coordinates print four decimals so a GPS pin stays exact', () => {
  assert.equal(formatCoordinate(19.07601234), '19.0760');
  assert.equal(formatCoordinate(-72.8776559), '-72.8777');
  assert.equal(formatCoordinate(0), '0.0000');
  assert.equal(formatCoordinate(null), '—');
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
    '../screens/integrated/RouteScreen_reports.tsx',
    '../screens/integrated/RouteScreen_credit-notes.tsx',
  ];
  for (const relative of printSources) {
    const source = require('node:fs').readFileSync(require('node:path').join(__dirname, relative), 'utf8');
    assert.doesNotMatch(source, /\.toFixed\(2\)/, `${relative} still formats money with toFixed`);
  }
});

test('screens do not format money by hand', () => {
  // A `₹` next to toFixed() bypasses Indian grouping, so screen and paper disagree.
  const fs = require('node:fs');
  const path = require('node:path');
  const roots = ['app', 'features', 'screens', 'components'];
  const offenders = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(path.join(__dirname, '..', dir), { withFileTypes: true })) {
      const relative = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(relative);
        continue;
      }
      if (!/\.tsx?$/.test(entry.name) || entry.name.endsWith('.d.ts')) continue;
      const source = fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');
      if (/₹\$?\{[^}]*\.toFixed\(/.test(source)) offenders.push(relative);
    }
  };
  roots.forEach(walk);
  assert.deepEqual(offenders, [], `format money with formatMoney/formatMoneyCompact: ${offenders.join(', ')}`);
});

test('ledger paise cross back into rupees without losing the sign', () => {
  assert.equal(fromMinor(125000), 1250);
  assert.equal(fromMinor(-25050), -250.5);
  assert.equal(fromMinor(1), 0.01);
  assert.equal(fromMinor(null), 0);
  assert.equal(fromMinor(undefined), 0);
  assert.equal(formatMoney(fromMinor(125050)), '₹1,250.50');
  assert.equal(formatMoney(fromMinor(-25050)), '-₹250.50');
});
