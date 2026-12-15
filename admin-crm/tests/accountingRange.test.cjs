const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveBooksRange, BOOKS_RANGE_PRESETS } = require('../.test-dist/features/accounting/accountingRange.js');

test('the fiscal year window starts in April, so January belongs to the year before', () => {
  const january = resolveBooksRange('fiscalYear', new Date(2026, 0, 15));
  assert.equal(january.from, '2025-04-01');
  assert.equal(january.to, '2026-03-31');
  assert.equal(january.label, 'FY 2025-26');

  const june = resolveBooksRange('fiscalYear', new Date(2026, 5, 15));
  assert.equal(june.from, '2026-04-01');
  assert.equal(june.to, '2027-03-31');
  assert.equal(june.label, 'FY 2026-27');
});

test('a month window covers the whole calendar month, leap day included', () => {
  const february = resolveBooksRange('month', new Date(2028, 1, 10));
  assert.equal(february.from, '2028-02-01');
  assert.equal(february.to, '2028-02-29');
});

test('the three-month window ends with the current month and never runs backwards', () => {
  const range = resolveBooksRange('quarter', new Date(2026, 0, 31));
  assert.equal(range.from, '2025-11-01');
  assert.equal(range.to, '2026-01-31');
});

test('all time sends no window at all so the server reads every posted entry', () => {
  const range = resolveBooksRange('all', new Date(2026, 0, 15));
  assert.equal(range.from, undefined);
  assert.equal(range.to, undefined);
  assert.equal(range.label, 'All time');
});

test('every preset the toolbar offers resolves to a label', () => {
  assert.equal(BOOKS_RANGE_PRESETS.length, 4);
  for (const preset of BOOKS_RANGE_PRESETS) {
    assert.ok(resolveBooksRange(preset.id, new Date(2026, 0, 15)).label.trim());
  }
});
