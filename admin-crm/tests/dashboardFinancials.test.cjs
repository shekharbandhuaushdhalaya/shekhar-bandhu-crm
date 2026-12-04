const test = require('node:test');
const assert = require('node:assert/strict');
const { getFinalizedSalesRevenue, sumPartyBalances, sumFinalizedNoteAdjustments, getMonthlySalesByFinancialYear } = require('../.test-dist/utils/dashboardFinancials.js');

test('finalized sales revenue uses taxable base and excludes drafts', () => {
  const revenue = getFinalizedSalesRevenue([
    { isFinalized: true, baseAmount: 100, amount: 118 },
    { isFinalized: true, amount: 50 },
    { isFinalized: false, baseAmount: 500, amount: 590 },
    { isFinalized: true, baseAmount: 'invalid', amount: 90 },
  ]);

  assert.equal(revenue, 150);
});

test('customer and vendor balance totals use regular and cash ledger balances', () => {
  const total = sumPartyBalances([
    { regularBalance: 100, cashBalance: 25 },
    { regularBalance: '200.50', cashBalance: '10.25' },
    { regularBalance: -5, cashBalance: 0 },
  ]);

  assert.equal(total, 330.75);
});

test('party balance total treats missing and invalid values as zero', () => {
  assert.equal(sumPartyBalances([{}, { regularBalance: 'bad', cashBalance: 20 }]), 20);
});

test('credit and debit note adjustments preserve zero taxable bases and ignore drafts', () => {
  const notes = [
    { status: 'finalized', partyType: 'Customer', type: 'credit_note', baseAmount: 0, totalAmount: 118 },
    { status: 'finalized', partyType: 'Customer', type: 'credit_note', baseAmount: 100, totalAmount: 118 },
    { status: 'draft', partyType: 'Customer', type: 'credit_note', baseAmount: 200, totalAmount: 236 },
    { status: 'finalized', partyType: 'Vendor', type: 'debit_note', baseAmount: '50', totalAmount: 59 },
  ];

  assert.equal(sumFinalizedNoteAdjustments(notes, 'Customer', 'credit_note'), 100);
  assert.equal(sumFinalizedNoteAdjustments(notes, 'Vendor', 'debit_note'), 50);
  assert.equal(sumFinalizedNoteAdjustments(notes, 'Vendor', 'credit_note'), 0);
});


test('monthly sales uses taxable base, preserves legacy fallback, and excludes drafts/out-of-year invoices', () => {
  const monthly = getMonthlySalesByFinancialYear([
    { isFinalized: true, date: '2026-04-10T12:00:00.000Z', baseAmount: 100, amount: 118 },
    { isFinalized: true, date: '2026-05-10T12:00:00.000Z', amount: 50 },
    { isFinalized: false, date: '2026-06-10T12:00:00.000Z', baseAmount: 500, amount: 590 },
    { isFinalized: true, date: '2027-03-31T12:00:00.000Z', baseAmount: 25, amount: 29.5 },
    { isFinalized: true, date: '2027-04-01T12:00:00.000Z', baseAmount: 999, amount: 1178.82 },
    { isFinalized: true, date: 'invalid-date', baseAmount: 999, amount: 1178.82 },
  ], 2026);

  assert.equal(monthly.length, 12);
  assert.equal(monthly[0], 100);
  assert.equal(monthly[1], 50);
  assert.equal(monthly[2], 0);
  assert.equal(monthly[11], 25);
  assert.equal(monthly.reduce((sum, value) => sum + value, 0), 175);
});
