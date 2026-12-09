const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({ authorize: () => (_req, _res, next) => next() }));
jest.mock('../middleware/validate', () => ({ validate: () => (_req, _res, next) => next() }));
jest.mock('../middleware/requiredIdempotency', () => (_req, _res, next) => next());
jest.mock('../utils/withTransaction', () => ({ withTransaction: jest.fn() }));
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn() }));
jest.mock('../utils/tenantContext', () => ({ getFirmId: jest.fn(() => 'firm-1') }));
jest.mock('../models/InventoryEntry');
jest.mock('../models/BatchProduction');
jest.mock('../models/Recall');
jest.mock('../models/StockLedger');
jest.mock('../models/Product');
jest.mock('../models/Warehouse');

const StockLedger = require('../models/StockLedger');
const router = require('../routes/inventory/inventory-entries');

describe('recent inventory movement feed', () => {
  const app = express();

  beforeAll(() => {
    app.use(express.json());
    app.use('/api/inventory-entries', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    StockLedger.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        limit: jest.fn().mockReturnValue({
          populate: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([{
              _id: '507f1f77bcf86cd799439011',
              type: 'OUT',
              qtyBoxes: -2,
              balanceBoxes: 8,
              reference: 'CH-100',
              warehouseName: 'Main Warehouse',
              batchNo: 'B-100',
              createdAt: new Date('2026-12-09T10:00:00.000Z'),
              productId: { productType: 'Herbal Tablets', size: '60 tabs' }
            }])
          })
        })
      })
    });
    StockLedger.countDocuments.mockResolvedValue(1);
  });

  test('returns newest source ledger movements with bounded limit and optional warehouse scope', async () => {
    const response = await request(app).get('/api/inventory-entries/recent-movements?warehouseId=507f1f77bcf86cd799439012&limit=20');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ total: 1, limit: 20 });
    expect(response.body.items[0]).toMatchObject({
      type: 'OUT',
      qtyBoxes: -2,
      balanceBoxes: 8,
      reference: 'CH-100',
      batchNo: 'B-100'
    });
    expect(StockLedger.find).toHaveBeenCalledWith({ warehouseId: { $eq: '507f1f77bcf86cd799439012' } });
    expect(StockLedger.countDocuments).toHaveBeenCalledWith({ warehouseId: { $eq: '507f1f77bcf86cd799439012' } });
  });

  test('rejects malformed limits before querying the ledger', async () => {
    const response = await request(app).get('/api/inventory-entries/recent-movements?limit=1e2');

    expect(response.status).toBe(400);
    expect(StockLedger.find).not.toHaveBeenCalled();
    expect(StockLedger.countDocuments).not.toHaveBeenCalled();
  });

  test('rejects object-shaped product identifiers before querying the ledger', async () => {
    const response = await request(app).get('/api/inventory-entries/recent-movements?productId[$ne]=null');

    expect(response.status).toBe(400);
    expect(StockLedger.find).not.toHaveBeenCalled();
  });
});
