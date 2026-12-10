const express = require('express');
const request = require('supertest');

jest.mock('../models/InventoryEntry');
jest.mock('../models/BatchProduction');
jest.mock('../models/Challan');
jest.mock('../models/StockLedger');
jest.mock('../models/RawMaterialEntry');
jest.mock('../models/RawMaterialLedger');
jest.mock('../middleware/authorize', () => ({ authorize: jest.fn(() => (req, _res, next) => next()) }));

const InventoryEntry = require('../models/InventoryEntry');
const BatchProduction = require('../models/BatchProduction');
const { classifyLot, lotCost, summarizeInventoryPosition } = require('../utils/inventoryPosition');
const router = require('../routes/inventory/reconciliation');

const NOW = new Date('2026-12-10T00:00:00Z');
const lot = (extra = {}) => ({ qtyBoxes: 10, packing: 10, qcStatus: 'approved', marketReleased: true, purchaseRate: 0, purchaseRateBasis: 'unknown', ...extra });

describe('classifyLot', () => {
  test('approved, released, unexpired stock is saleable', () => {
    expect(classifyLot(lot(), { now: NOW })).toBe('saleable');
  });
  test('QC status and release gate decide held, quarantined and awaiting-release stock', () => {
    expect(classifyLot(lot({ qcStatus: 'under_test' }), { now: NOW })).toBe('qc_held');
    expect(classifyLot(lot({ qcStatus: undefined }), { now: NOW })).toBe('qc_held');
    expect(classifyLot(lot({ qcStatus: 'rejected' }), { now: NOW })).toBe('quarantined');
    expect(classifyLot(lot({ marketReleased: false }), { now: NOW })).toBe('awaiting_release');
  });
  test('recalled and expired always outrank saleable and approved', () => {
    const recalledBatchIds = new Set(['b1']);
    expect(classifyLot(lot({ productionBatchId: 'b1' }), { now: NOW, recalledBatchIds })).toBe('recalled');
    expect(classifyLot(lot({ productionBatchId: 'b1', expiryDate: '2020-01-01' }), { now: NOW, recalledBatchIds })).toBe('recalled');
    expect(classifyLot(lot({ expiryDate: '2026-12-09T23:59:59Z' }), { now: NOW })).toBe('expired');
    expect(classifyLot(lot({ expiryDate: '2026-12-10T00:00:01Z' }), { now: NOW })).toBe('saleable');
  });
});

describe('lotCost', () => {
  test('never infers cost when the unit basis or rate is missing', () => {
    expect(lotCost(lot({ purchaseRate: 50, purchaseRateBasis: 'unknown' }))).toBeNull();
    expect(lotCost(lot({ purchaseRate: 50, purchaseRateBasis: undefined }))).toBeNull();
    expect(lotCost(lot({ purchaseRate: 0, purchaseRateBasis: 'per_box' }))).toBeNull();
    expect(lotCost(lot({ purchaseRate: -5, purchaseRateBasis: 'per_box' }))).toBeNull();
    expect(lotCost(lot({ purchaseRate: 5, purchaseRateBasis: 'per_piece', packing: 0 }))).toBeNull();
  });
  test('values lots only on a recorded basis', () => {
    expect(lotCost(lot({ purchaseRate: 50, purchaseRateBasis: 'per_box' }))).toBe(500);
    expect(lotCost(lot({ purchaseRate: 5, purchaseRateBasis: 'per_piece' }))).toBe(500);
  });
});

describe('summarizeInventoryPosition', () => {
  test('separates statuses, reports cost coverage and flags a currency-less valuation', () => {
    const summary = summarizeInventoryPosition([
      lot({ purchaseRate: 50, purchaseRateBasis: 'per_box' }),
      lot({ qtyBoxes: 4 }),
      lot({ qcStatus: 'under_test', qtyBoxes: 3 }),
      lot({ qcStatus: 'rejected', qtyBoxes: 2 }),
      lot({ expiryDate: '2020-01-01', qtyBoxes: 1 }),
      lot({ qtyBoxes: 0 })
    ], { now: NOW });
    expect(summary.statuses.saleable).toMatchObject({ lots: 2, qtyBoxes: 14, costedLots: 1, uncostedLots: 1, uncostedQtyBoxes: 4, recordedCost: 500 });
    expect(summary.statuses.qc_held).toMatchObject({ lots: 1, qtyBoxes: 3, recordedCost: null });
    expect(summary.statuses.quarantined.qtyBoxes).toBe(2);
    expect(summary.statuses.expired.qtyBoxes).toBe(1);
    expect(summary.valuation).toMatchObject({ currencyBasis: 'not_recorded', status: 'partial_uncosted_stock_present' });
  });
  test('reports negative and invalid quantities as anomalies instead of netting them', () => {
    const summary = summarizeInventoryPosition([lot({ qtyBoxes: -3 }), lot({ qtyBoxes: 'x' }), lot({ qtyBoxes: 5 })], { now: NOW });
    expect(summary.anomalies).toEqual({ negativeQtyLots: 1, nonFiniteQtyLots: 1, negativeQtyBoxes: -3 });
    expect(summary.statuses.saleable.qtyBoxes).toBe(5);
  });
});

describe('GET /api/inventory/reconciliation/position', () => {
  let app;
  const chain = value => { const c = { select: jest.fn(() => c), limit: jest.fn(() => c), lean: jest.fn(() => Promise.resolve(value)) }; return c; };
  beforeAll(() => { app = express(); app.use('/api/inventory/reconciliation', router); });
  beforeEach(() => {
    jest.clearAllMocks();
    InventoryEntry.find.mockImplementation(() => chain([lot({ productionBatchId: '507f1f77bcf86cd799439033' }), lot({ qtyBoxes: 2 })]));
    BatchProduction.find.mockImplementation(() => chain([{ _id: '507f1f77bcf86cd799439033' }]));
  });
  test('classifies recalled batch stock using the batch recall hold', async () => {
    const res = await request(app).get('/api/inventory/reconciliation/position');
    expect(res.status).toBe(200);
    expect(res.body.statuses.recalled.qtyBoxes).toBe(10);
    expect(res.body.statuses.saleable.qtyBoxes).toBe(2);
    expect(BatchProduction.find.mock.calls[0][0]).toMatchObject({ 'recallHold.active': true });
    expect(res.body.checkedLots).toBe(2);
  });
  test('validates filters and refuses oversized results instead of truncating', async () => {
    expect((await request(app).get('/api/inventory/reconciliation/position?warehouseId=nope')).status).toBe(400);
    expect((await request(app).get('/api/inventory/reconciliation/position?productId=507f1f77bcf86cd799439033')).status).toBe(400);
    InventoryEntry.find.mockImplementation(() => chain(new Array(20001).fill(lot())));
    const res = await request(app).get('/api/inventory/reconciliation/position');
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('INVENTORY_POSITION_TOO_LARGE');
  });
});
