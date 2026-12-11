const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => {
  // Suites stub only the pieces they need; alias the OR-helper so the
  // batch stage route registers without a dedicated stub.
  const mod = ({
  authorize: () => (req, res, next) => { req.user = { role: 'store', firmRole: 'store' }; next(); },
  getRolePermissions: jest.fn(),
});
  mod.authorizeAny = mod.authorize;
  return mod;
});

jest.mock('../routes/inventory/inventory-entries', () => {
  const actual = jest.requireActual('../routes/inventory/inventory-entries');
  return actual;
});

const { getRolePermissions } = require('../middleware/authorize');
const InventoryEntry = require('../models/InventoryEntry');
const BatchProduction = require('../models/BatchProduction');
const inventoryEntryRoutes = require('../routes/inventory/inventory-entries');
const batchRoutes = require('../routes/manufacturing/batchProductions');

const row = () => ({
  _id: '507f1f77bcf86cd799439011',
  productType: 'Cough Syrup',
  qtyBoxes: 4,
  purchaseRate: 250,
  purchaseRateBasis: 'per_box',
});

const mockFind = (rows) => {
  jest.spyOn(InventoryEntry, 'find').mockReturnValue({
    sort: () => ({ lean: () => Promise.resolve(rows) }),
  });
};

let app;

beforeAll(() => {
  app = express();
  app.use(express.json());
  app.use('/api/inventory-entries', inventoryEntryRoutes);
  app.use('/api/batch-productions', batchRoutes);
});

describe('inventory value visibility', () => {

  afterEach(() => jest.restoreAllMocks());

  it('drops cost fields when the caller cannot view inventory value', async () => {
    getRolePermissions.mockResolvedValue(['inventory:view']);
    mockFind([row()]);

    const res = await request(app).get('/api/inventory-entries');

    expect(res.status).toBe(200);
    expect(res.body[0]).not.toHaveProperty('purchaseRate');
    expect(res.body[0]).not.toHaveProperty('purchaseRateBasis');
    expect(res.body[0].qtyBoxes).toBe(4);
  });

  it('keeps cost fields when the caller can view inventory value', async () => {
    getRolePermissions.mockResolvedValue(['inventory:view', 'inventory:viewValue']);
    mockFind([row()]);

    const res = await request(app).get('/api/inventory-entries');

    expect(res.status).toBe(200);
    expect(res.body[0].purchaseRate).toBe(250);
  });
});

describe('manufacturing value visibility', () => {
  const batchRow = () => ({
    _id: '507f1f77bcf86cd799439012',
    batchNo: 'AY-2026-001',
    status: 'in_progress',
    rawMaterialCost: 12000,
    overheadCost: 3000,
    jobWorkCharges: 500,
    totalCost: 15500,
    costPerUnit: 31,
  });

  const mockBatchFind = (rows) => {
    jest.spyOn(BatchProduction, 'find').mockReturnValue({
      select: () => ({ populate: () => ({ populate: () => ({ sort: () => ({ lean: () => Promise.resolve(rows) }) }) }) }),
    });
    jest.spyOn(BatchProduction, 'countDocuments').mockResolvedValue(rows.length);
  };

  it('drops cost fields from the batch list when the caller cannot view value', async () => {
    getRolePermissions.mockResolvedValue(['manufacturing:view']);
    mockBatchFind([batchRow()]);

    const res = await request(app).get('/api/batch-productions');

    expect(res.status).toBe(200);
    expect(res.body[0]).not.toHaveProperty('rawMaterialCost');
    expect(res.body[0]).not.toHaveProperty('totalCost');
    expect(res.body[0]).not.toHaveProperty('costPerUnit');
    expect(res.body[0].batchNo).toBe('AY-2026-001');
  });

  it('keeps manufacturing cost fields for value-visible roles', async () => {
    getRolePermissions.mockResolvedValue(['manufacturing:view', 'inventory:viewValue']);
    mockBatchFind([batchRow()]);

    const res = await request(app).get('/api/batch-productions');

    expect(res.status).toBe(200);
    expect(res.body[0].rawMaterialCost).toBe(12000);
  });
});
