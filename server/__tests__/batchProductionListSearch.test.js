const express = require('express');
const request = require('supertest');

jest.mock('../models/BatchProduction');
jest.mock('../middleware/authorize', () => {
  // Suites stub only the pieces they need; alias the OR-helper so the
  // batch stage route registers without a dedicated stub.
  const mod = ({
  authorize: () => (req, res, next) => {
    req.user = { id: '507f1f77bcf86cd799439011', role: 'admin', firmId: '507f1f77bcf86cd799439012' };
    next();
  }
});
  mod.authorizeAny = mod.authorize;
  return mod;
});

const BatchProduction = require('../models/BatchProduction');
const router = require('../routes/manufacturing/batchProductions');

describe('manufacturing batch list search', () => {
  let app;
  let query;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/batch-productions', router);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    query = {
      select: jest.fn().mockReturnThis(),
      populate: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([{ _id: 'batch-1', batchNo: 'BATCH.*-01' }])
    };
    BatchProduction.find.mockReturnValue(query);
    BatchProduction.countDocuments.mockResolvedValue(1);
  });

  test('matches regex metacharacters literally and applies bounded pagination', async () => {
    const response = await request(app)
      .get('/api/batch-productions')
      .query({ search: 'BATCH.*', limit: '20', skip: '0' });

    expect(response.status).toBe(200);
    const filter = BatchProduction.find.mock.calls[0][0];
    expect(filter.batchNo.$regex).toBe('BATCH\\.\\*');
    const literalMatcher = new RegExp(filter.batchNo.$regex, filter.batchNo.$options);
    expect(literalMatcher.test('BATCH.*-01')).toBe(true);
    expect(literalMatcher.test('BATCHxyz-01')).toBe(false);
    expect(query.skip).toHaveBeenCalledWith(0);
    expect(query.limit).toHaveBeenCalledWith(20);
    expect(BatchProduction.countDocuments).toHaveBeenCalledWith(filter);
    expect(response.body.total).toBe(1);
  });

  test('rejects object-valued and oversized search terms before querying', async () => {
    const objectValue = await request(app)
      .get('/api/batch-productions')
      .query({ 'search[$ne]': 'x' });
    expect(objectValue.status).toBe(400);

    const oversized = await request(app)
      .get('/api/batch-productions')
      .query({ search: 'x'.repeat(81) });
    expect(oversized.status).toBe(400);
    expect(BatchProduction.find).not.toHaveBeenCalled();
    expect(BatchProduction.countDocuments).not.toHaveBeenCalled();
  });

  test.each([
    [{ limit: '-1', skip: '0' }, 'negative limit'],
    [{ limit: '501', skip: '0' }, 'oversized limit'],
    [{ limit: '1.5', skip: '0' }, 'fractional limit'],
    [{ limit: '20', skip: '-1' }, 'negative skip'],
    [{ limit: '20', skip: '1.5' }, 'fractional skip'],
    [{ skip: '20' }, 'skip without limit']
  ])('rejects invalid pagination parameters (%s)', async (params) => {
    const response = await request(app).get('/api/batch-productions').query(params);
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_BATCH_PAGINATION');
    expect(BatchProduction.find).not.toHaveBeenCalled();
    expect(BatchProduction.countDocuments).not.toHaveBeenCalled();
  });

  test('combines batch-number search with the validated status filter', async () => {
    const response = await request(app)
      .get('/api/batch-productions')
      .query({ search: 'AYU-24', status: 'completed' });

    expect(response.status).toBe(200);
    expect(BatchProduction.find.mock.calls[0][0]).toEqual({
      status: { $eq: 'completed' },
      batchNo: { $regex: 'AYU-24', $options: 'i' }
    });
  });
});
