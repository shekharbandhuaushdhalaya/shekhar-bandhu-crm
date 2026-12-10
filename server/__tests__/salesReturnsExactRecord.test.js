const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');

jest.mock('../models/SalesReturn', () => ({ find: jest.fn(), countDocuments: jest.fn() }));
jest.mock('../services/salesReturnService', () => ({
  createSalesReturn: jest.fn(), postSalesReturn: jest.fn(), reverseSalesReturn: jest.fn(), dispositionSalesReturnItem: jest.fn()
}));
jest.mock('../middleware/authorize', () => ({ authorize: () => (_req, _res, next) => next() }));
jest.mock('../middleware/requiredIdempotency', () => (_req, _res, next) => next());
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn() }));

const SalesReturn = require('../models/SalesReturn');
const router = require('../routes/sales/salesReturns');

describe('sales return exact-record query', () => {
  const id = '507f1f77bcf86cd799439011';
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/sales-returns', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    SalesReturn.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        skip: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([{ _id: id, returnNo: 'SR-00001' }]) })
        })
      })
    });
    SalesReturn.countDocuments.mockResolvedValue(1);
  });

  test('filters the authorised return list by a validated return ObjectId', async () => {
    const response = await request(app).get('/api/sales-returns?returnId=' + id + '&page=1&limit=25');
    expect(response.status).toBe(200);
    expect(SalesReturn.find).toHaveBeenCalledWith({ _id: new mongoose.Types.ObjectId(id) });
    expect(response.body.items).toHaveLength(1);
  });

  test('searches return numbers literally and rejects oversized search terms', async () => {
    const response = await request(app).get('/api/sales-returns?search=SR.*&page=1&limit=25');
    expect(response.status).toBe(200);
    expect(SalesReturn.find).toHaveBeenCalledWith({
      returnNo: { $regex: 'SR\\.\\*', $options: 'i' }
    });

    jest.clearAllMocks();
    const oversized = await request(app).get('/api/sales-returns?search=' + 'x'.repeat(81) + '&page=1&limit=25');
    expect(oversized.status).toBe(400);
    expect(SalesReturn.find).not.toHaveBeenCalled();
  });

  test('rejects malformed return identifiers before querying', async () => {
    const response = await request(app).get('/api/sales-returns?returnId=not-an-object-id&page=1&limit=25');
    expect(response.status).toBe(400);
    expect(SalesReturn.find).not.toHaveBeenCalled();
  });
});
