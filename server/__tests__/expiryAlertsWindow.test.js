const express = require('express');
const request = require('supertest');

jest.mock('../models/InventoryEntry');
jest.mock('../models/RawMaterialEntry');
jest.mock('../models/RolePermission');

const InventoryEntry = require('../models/InventoryEntry');
const RawMaterialEntry = require('../models/RawMaterialEntry');
const RolePermission = require('../models/RolePermission');
const router = require('../routes/inventory/inventory-entries');
const rawMaterialEntries = require('../routes/manufacturing/rawMaterialEntries');

const ALERT_LIMIT = 200;
const DAY = 24 * 60 * 60 * 1000;

function entry(overrides) {
  return {
    _id: '507f1f77bcf86cd799439011',
    warehouseName: 'Main',
    productType: 'Tablet',
    size: '10x10',
    batchNo: 'B-1',
    qtyBoxes: 10,
    expiryDate: new Date(),
    ...overrides,
  };
}

describe('finished-goods expiry alerts', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: '507f191e810c19729de860ea', firmId: '507f191e810c19729de860eb', role: 'admin' };
      next();
    });
    app.use('/api/inventory-entries', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    RolePermission.getEffectivePermissions = jest.fn().mockResolvedValue({ permissions: ['*'], mfaPermissions: [] });
  });

  function mockPage(rows) {
    const limit = jest.fn(function () { return this; });
    InventoryEntry.find.mockReturnValue({
      sort: jest.fn(function () { return this; }),
      limit,
      lean: jest.fn().mockResolvedValue(rows),
    });
    return limit;
  }

  test('asks the collection for the page, not for every batch the firm ever made', async () => {
    const limit = mockPage([]);
    InventoryEntry.aggregate.mockResolvedValue([]);

    const response = await request(app).get('/api/inventory-entries/expiry-alerts?days=30');
    expect(response.status).toBe(200);

    const [match] = InventoryEntry.find.mock.calls[0];
    expect(match.qtyBoxes).toEqual({ $gt: 0 });
    expect(match.expiryDate.$lte).toBeInstanceOf(Date);
    expect(match.expiryDate.$ne).toBeNull();
    expect(limit).toHaveBeenCalledWith(ALERT_LIMIT);
  });

  test('reports the window\'s counts, not the length of the page it returned', async () => {
    InventoryEntry.aggregate.mockResolvedValue([
      { _id: true, count: 12 },
      { _id: false, count: 5 },
    ]);
    mockPage([
      entry({ batchNo: 'EXPIRED', expiryDate: new Date(Date.now() - 2 * DAY) }),
      entry({ batchNo: 'SOON', expiryDate: new Date(Date.now() + 3 * DAY) }),
    ]);

    const response = await request(app).get('/api/inventory-entries/expiry-alerts?days=30');
    expect(response.status).toBe(200);
    expect(response.body.total).toBe(17);
    expect(response.body.expiredCount).toBe(12);
    expect(response.body.expiringSoonCount).toBe(5);
    expect(response.body.alerts).toHaveLength(2);
  });

  test('dates the page from now: an expired batch and a near-expiry batch are told apart', async () => {
    InventoryEntry.aggregate.mockResolvedValue([]);
    mockPage([
      entry({ batchNo: 'EXPIRED', expiryDate: new Date(Date.now() - 2 * DAY) }),
      entry({ batchNo: 'SOON', expiryDate: new Date(Date.now() + 3 * DAY) }),
    ]);

    const response = await request(app).get('/api/inventory-entries/expiry-alerts');
    const byBatch = Object.fromEntries(response.body.alerts.map(a => [a.batchNo, a]));
    expect(byBatch.EXPIRED.status).toBe('expired');
    expect(byBatch.EXPIRED.daysToExpiry).toBeLessThan(0);
    expect(byBatch.SOON.status).toBe('expiring_soon');
    expect(byBatch.SOON.daysToExpiry).toBeGreaterThan(0);
  });

  test('a window with nothing in it answers zeroes rather than a missing total', async () => {
    InventoryEntry.aggregate.mockResolvedValue([]);
    mockPage([]);

    const response = await request(app).get('/api/inventory-entries/expiry-alerts');
    expect(response.body).toMatchObject({ alerts: [], total: 0, expiredCount: 0, expiringSoonCount: 0, limit: ALERT_LIMIT });
  });
});

describe('raw-material expiry register', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { id: '507f191e810c19729de860ea', firmId: '507f191e810c19729de860eb', role: 'admin' };
      next();
    });
    app.get('/api/raw-materials/expiry-alerts', rawMaterialEntries.listExpiryAlerts);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  function mockRegister(rows, total) {
    const skip = jest.fn(function () { return this; });
    const limit = jest.fn(function () { return this; });
    RawMaterialEntry.find.mockReturnValue({
      populate: jest.fn(function () { return this; }),
      sort: jest.fn(function () { return this; }),
      skip,
      limit,
      lean: jest.fn().mockResolvedValue(rows),
    });
    RawMaterialEntry.countDocuments.mockResolvedValue(total);
    return { skip, limit };
  }

  test('a caller that asks for nothing still gets a window, and the count that window came from', async () => {
    const { skip, limit } = mockRegister([entry({ batchNo: 'RM-1' })], 640);
    const response = await request(app).get('/api/raw-materials/expiry-alerts');

    expect(response.status).toBe(200);
    expect(Array.isArray(response.body)).toBe(true);
    expect(response.body).toHaveLength(1);
    expect(response.headers['x-total-count']).toBe('640');
    expect(skip).toHaveBeenCalledWith(0);
    expect(limit).toHaveBeenCalledWith(500);
  });

  test('a caller that asks for a page gets the envelope, not the array', async () => {
    mockRegister([], 640);
    const response = await request(app).get('/api/raw-materials/expiry-alerts?page=2&limit=10');

    expect(response.body).toMatchObject({ total: 640, page: 2, limit: 10, totalPages: 64 });
    expect(response.body.items).toEqual([]);
  });
});
