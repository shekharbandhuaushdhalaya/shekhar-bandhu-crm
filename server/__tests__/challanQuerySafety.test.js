const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/validate', () => ({ validate: () => (req, res, next) => next() }));
jest.mock('../middleware/requiredIdempotency', () => (req, res, next) => next());
jest.mock('../models/Challan');

const Challan = require('../models/Challan');
const router = require('../routes/sales/challans');

describe('Challan query input validation', () => {
  const app = express();

  beforeAll(() => {
    app.use(express.json());
    app.use('/api/challans', router);
  });

  beforeEach(() => jest.clearAllMocks());

  test('rejects repeated search parameters before creating a Mongo filter', async () => {
    const response = await request(app).get('/api/challans?search=one&search=two');
    expect(response.status).toBe(400);
    expect(Challan.find).not.toHaveBeenCalled();
  });

  test('rejects object-shaped sales order identifiers before database lookup', async () => {
    const response = await request(app).post('/api/challans').send({
      challanNo: 'CH-SEC-01',
      challanType: 'sale',
      salesOrderId: { $ne: null },
      warehouseId: '507f1f77bcf86cd799439011',
      items: []
    });
    expect(response.status).toBe(400);
  });
});
