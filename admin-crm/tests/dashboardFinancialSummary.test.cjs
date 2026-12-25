const test = require('node:test');
const assert = require('node:assert/strict');
const { getDashboardFinancialSummary } = require('../.test-dist/utils/dashboardFinancialSummary.js');

test('financial summary filters sales and note adjustments to the selected period', () => {
  const summary = getDashboardFinancialSummary([
    { isFinalized: true, date: '2026-12-02T10:00:00.000Z', baseAmount: 100 },
    { isFinalized: true, date: '2026-11-15T10:00:00.000Z', baseAmount: 900 },
    { isFinalized: false, date: '2026-12-03T10:00:00.000Z', baseAmount: 500 },
  ], [
    { status: 'finalized', type: 'credit_note', partyType: 'Customer', date: '2026-12-03', baseAmount: 10 },
    { status: 'finalized', type: 'debit_note', partyType: 'Customer', date: '2026-11-20', baseAmount: 50 },
    { status: 'finalized', type: 'credit_note', partyType: 'Vendor', date: '2026-12-04', baseAmount: 2 },
  ], 'thisMonth', new Date('2026-12-04T12:00:00.000Z'));

  assert.equal(summary.revenue, 90);
  assert.equal(summary.from, new Date(2026, 11, 1, 0, 0, 0, 0).toISOString());
});

test('last-month summary includes transactions through the final millisecond', () => {
  const summary = getDashboardFinancialSummary([
    { isFinalized: true, date: new Date(2026, 10, 30, 23, 59, 59, 999).toISOString(), baseAmount: 25 },
    { isFinalized: true, date: '2026-12-01T00:00:00.000Z', baseAmount: 50 },
  ], [], 'lastMonth', new Date('2026-12-04T12:00:00.000Z'));

  assert.equal(summary.revenue, 25);
});

test('financial summary excludes records without a usable date', () => {
  const summary = getDashboardFinancialSummary([
    { isFinalized: true, baseAmount: 500 },
  ], [], 'thisMonth', new Date('2026-12-04T12:00:00.000Z'));

  assert.equal(summary.revenue, 0);
});

test('the dashboard summary answers revenue only, never a profit figure', () => {
  const summary = getDashboardFinancialSummary([], [], 'thisMonth', new Date('2026-12-04T12:00:00.000Z'));

  assert.deepEqual(Object.keys(summary).sort(), ['from', 'revenue', 'to']);
});
