const test = require('node:test');
const assert = require('node:assert/strict');
const { getFinalizedSalesCostEstimate } = require('../.test-dist/utils/dashboardCostEstimate.js');

test('historical sales use the latest finalized purchase rate on or before each sale date', () => {
  const total = getFinalizedSalesCostEstimate([
    { isFinalized: true, date: '2026-11-15T00:00:00.000Z', items: [{ productId: 'p1', qty: 2 }] },
    { isFinalized: true, date: '2026-12-15T00:00:00.000Z', items: [{ productId: 'p1', qty: 3 }] },
  ], [
    { isFinalized: true, date: '2026-12-01T00:00:00.000Z', items: [{ productId: 'p1', rate: 20 }] },
    { isFinalized: true, date: '2026-10-01T00:00:00.000Z', items: [{ productId: 'p1', rate: 10 }] },
  ]);

  assert.equal(total, 80);
});

test('draft purchases and purchases after a sale do not price that sale', () => {
  const total = getFinalizedSalesCostEstimate([
    { isFinalized: true, date: '2026-10-15', items: [{ productId: 'p1', qty: 4 }] },
  ], [
    { isFinalized: false, date: '2026-10-01', items: [{ productId: 'p1', rate: 99 }] },
    { isFinalized: true, date: '2026-11-01', items: [{ productId: 'p1', rate: 50 }] },
  ]);

  assert.equal(total, 0);
});

test('cost estimate supports populated product ids, packing quantities and createdAt fallback', () => {
  const total = getFinalizedSalesCostEstimate([
    { isFinalized: true, createdAt: '2026-11-02', items: [{ productId: { _id: 'p1' }, qty: 2, boxes: 2, packing: 10 }] },
  ], [
    { isFinalized: true, createdAt: '2026-11-01', items: [{ productId: 'p1', rate: '3.5' }] },
  ]);

  assert.equal(total, 70);
});

test('same-day purchases are eligible and invoice response ordering does not affect cost', () => {
  const purchases = [
    { isFinalized: true, date: '2026-11-02T12:00:00.000Z', items: [{ productId: 'p1', rate: 8 }] },
    { isFinalized: true, date: '2026-11-02T08:00:00.000Z', items: [{ productId: 'p1', rate: 6 }] },
  ];
  const sale = [{ isFinalized: true, date: '2026-11-02T18:00:00.000Z', items: [{ productId: 'p1', qty: 1 }] }];

  assert.equal(getFinalizedSalesCostEstimate(sale, purchases), 8);
  assert.equal(getFinalizedSalesCostEstimate(sale, purchases.reverse()), 8);
});

test('same-day invoice dates use creation order so later-entered purchases cannot reprice an earlier sale', () => {
  const total = getFinalizedSalesCostEstimate([
    { isFinalized: true, date: '2026-11-02T00:00:00.000Z', createdAt: '2026-11-02T10:00:00.000Z', items: [{ productId: 'p1', qty: 2 }] },
  ], [
    { isFinalized: true, date: '2026-11-02T00:00:00.000Z', createdAt: '2026-11-02T12:00:00.000Z', items: [{ productId: 'p1', rate: 8 }] },
    { isFinalized: true, date: '2026-11-02T00:00:00.000Z', createdAt: '2026-11-02T09:00:00.000Z', items: [{ productId: 'p1', rate: 6 }] },
  ]);

  assert.equal(total, 12);
});
