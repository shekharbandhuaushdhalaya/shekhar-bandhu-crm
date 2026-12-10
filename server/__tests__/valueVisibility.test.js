const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, res, next) => { req.user = { role: 'store', firmRole: 'store' }; next(); },
  getRolePermissions: jest.fn(),
}));

jest.mock('../routes/inventory/inventory-entries', () => {
  const actual = jest.requireActual('../routes/inventory/inventory-entries');
  return actual;
});

const { getRolePermissions } = require('../middleware/authorize');
const InventoryEntry = require('../models/InventoryEntry');
const inventoryEntryRoutes = require('../routes/inventory/inventory-entries');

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

describe('inventory value visibility', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/inventory-entries', inventoryEntryRoutes);
  });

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
