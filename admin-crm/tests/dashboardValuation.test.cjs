const test = require('node:test');
const assert = require('node:assert/strict');
const { getLatestPurchaseRates, getProductId, getFinalizedSalesRevenue } = require('../.test-dist/utils/dashboardValuation.js');

test('latest finalized purchase rate is selected by invoice date, not response order', () => {
  const rates = getLatestPurchaseRates([
    { isFinalized: true, date: '2026-12-01T00:00:00.000Z', items: [{ productId: 'product-a', rate: 14 }] },
    { isFinalized: true, date: '2026-10-01T00:00:00.000Z', items: [{ productId: 'product-a', rate: 11 }] },
    { isFinalized: true, date: '2026-11-01T00:00:00.000Z', items: [{ productId: 'product-b', rate: 8 }] },
  ]);

  assert.deepEqual(rates, { 'product-a': 14, 'product-b': 8 });
});

test('draft invoices and invalid purchase rates are excluded', () => {
  const rates = getLatestPurchaseRates([
    { isFinalized: true, date: '2026-11-01', items: [{ productId: 'product-a', rate: 10 }] },
    { isFinalized: false, date: '2026-12-01', items: [{ productId: 'product-a', rate: 99 }] },
    { isFinalized: true, date: '2026-12-02', items: [{ productId: 'product-b', rate: 'invalid' }, { productId: 'product-c', rate: -1 }] },
  ]);

  assert.deepEqual(rates, { 'product-a': 10 });
});

test('purchase rates support populated product references and createdAt fallback', () => {
  const rates = getLatestPurchaseRates([
    { isFinalized: true, createdAt: '2026-11-01T00:00:00.000Z', items: [{ productId: { _id: 'product-a' }, rate: '12.5' }] },
  ]);

  assert.deepEqual(rates, { 'product-a': 12.5 });
});

test('product identifiers support both raw ids and populated references', () => {
  assert.equal(getProductId('product-a'), 'product-a');
  assert.equal(getProductId({ _id: 'product-b', name: 'Product B' }), 'product-b');
  assert.equal(getProductId(null), '');
});

test('finalized sales revenue uses taxable base and excludes draft invoices', () => {
  const revenue = getFinalizedSalesRevenue([
    { isFinalized: true, baseAmount: 100, amount: 118 },
    { isFinalized: true, amount: 50 },
    { isFinalized: false, baseAmount: 500, amount: 590 },
    { isFinalized: true, baseAmount: 'invalid', amount: 90 },
  ]);

  assert.equal(revenue, 150);
});
