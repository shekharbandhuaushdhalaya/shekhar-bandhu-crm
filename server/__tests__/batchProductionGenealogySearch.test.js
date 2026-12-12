const express = require('express');
const request = require('supertest');

jest.mock('../models/BatchProduction');
jest.mock('../middleware/authorize', () => {
  // Suites stub only the pieces they need; alias the OR-helper so the
  // batch stage route registers without a dedicated stub.
  const mod = ({
  authorize: () => (req, res, next) => {
    req.user = { id: '507f1f77bcf86cd799439011', role: 'admin' };
    next();
  }
});
  mod.authorizeAny = mod.authorize;
  return mod;
});

const BatchProduction = require('../models/BatchProduction');
const router = require('../routes/manufacturing/batchProductions');

describe('manufacturing genealogy search input safety', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/batch-productions', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    const single = {
      populate: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(null)
    };
    const multiple = {
      populate: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([])
    };
    BatchProduction.findOne.mockReturnValue(single);
    BatchProduction.find.mockReturnValue(multiple);
  });

  test('treats regex metacharacters as literal batch-number characters', async () => {
    const response = await request(app)
      .get('/api/batch-productions/genealogy/search')
      .query({ q: '.*' });

    expect(response.status).toBe(404);
    const filter = BatchProduction.findOne.mock.calls[0][0];
    expect(filter.batchNo.$regex).toBeInstanceOf(RegExp);
    expect(filter.batchNo.$regex.test('.*')).toBe(true);
    expect(filter.batchNo.$regex.test('ANYTHING')).toBe(false);
  });

  test('rejects non-string search parameters before querying MongoDB', async () => {
    const response = await request(app)
      .get('/api/batch-productions/genealogy/search?q[$ne]=x');

    expect(response.status).toBe(400);
    expect(BatchProduction.findOne).not.toHaveBeenCalled();
    expect(BatchProduction.find).not.toHaveBeenCalled();
  });
});
