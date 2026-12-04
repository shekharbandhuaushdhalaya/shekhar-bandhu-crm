const test = require('node:test');
const assert = require('node:assert/strict');
const { getFinalizedSalesRevenue, sumPartyBalances } = require('../.test-dist/utils/dashboardFinancials.js');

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
