const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({ authorize: () => (_req, _res, next) => next() }));
jest.mock('../models/SampleConversion');

const SampleConversion = require('../models/SampleConversion');
const router = require('../routes/crm/sampleConversions');

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.user = { id: 'u1', firmId: '507f1f77bcf86cd799439010', role: 'admin' };
  next();
});
app.use('/api/sample-conversions', router);

function pageOf(rows) {
  const chain = {
    sort: jest.fn(() => chain),
    skip: jest.fn(() => chain),
    limit: jest.fn(() => chain),
    lean: jest.fn().mockResolvedValue(rows),
  };
  SampleConversion.find.mockReturnValue(chain);
  return chain;
}

function summaryOf(values) {
  SampleConversion.aggregate.mockResolvedValue([values]);
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('GET /api/sample-conversions answers a window', () => {
  test('an unpaged call still gets one page, and the true count in a header', async () => {
    const chain = pageOf([{ _id: 'r1' }]);
    summaryOf({ total: 120, samplesGiven: 300, converted: 40, prescriptionRevenue: 9000 });

    const res = await request(app).get('/api/sample-conversions');

    expect(res.status).toBe(200);
    expect(res.headers['x-total-count']).toBe('120');
    expect(res.body.records).toHaveLength(1);
    expect(chain.skip).toHaveBeenCalledWith(0);
    expect(chain.limit).toHaveBeenCalledWith(50);
    expect(res.body).toMatchObject({ page: 1, limit: 50, hasMore: true });
  });

  test('page two asks the database for the second slice and says there is no more', async () => {
    const chain = pageOf([{ _id: 'r51' }]);
    summaryOf({ total: 51, samplesGiven: 10, converted: 1, prescriptionRevenue: 100 });

    const res = await request(app).get('/api/sample-conversions?page=2&limit=50');

    expect(chain.skip).toHaveBeenCalledWith(50);
    expect(chain.limit).toHaveBeenCalledWith(50);
    expect(res.body).toMatchObject({ page: 2, limit: 50, hasMore: false });
  });

  test('a malformed page is refused instead of silently read as page one', async () => {
    pageOf([]);
    summaryOf({ total: 0, samplesGiven: 0, converted: 0, prescriptionRevenue: 0 });

    const res = await request(app).get('/api/sample-conversions?limit=0');

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: 'INVALID_PAGINATION', field: 'limit' });
  });

  test('the sort ends with _id so a row cannot land on two pages', async () => {
    const chain = pageOf([]);
    summaryOf({ total: 0, samplesGiven: 0, converted: 0, prescriptionRevenue: 0 });

    await request(app).get('/api/sample-conversions');

    expect(chain.sort).toHaveBeenCalledWith({ givenDate: -1, _id: -1 });
  });
});

describe('the summary describes the filter, not the page', () => {
  test('the rate is computed over every matching record while one page is drawn', async () => {
    pageOf([{ _id: 'r1' }, { _id: 'r2' }]);
    summaryOf({ total: 80, samplesGiven: 320, converted: 25, prescriptionRevenue: 12500 });

    const res = await request(app).get('/api/sample-conversions?limit=2');

    expect(res.body.records).toHaveLength(2);
    expect(res.body).toMatchObject({
      total: 80,
      totalConverted: 25,
      totalSamplesGiven: 320,
      totalPrescriptionRevenue: 12500,
      conversionRatePercent: 31.3,
    });
  });

  test('the aggregate carries the same filter the list does', async () => {
    pageOf([]);
    summaryOf({ total: 0, samplesGiven: 0, converted: 0, prescriptionRevenue: 0 });

    await request(app).get('/api/sample-conversions?status=pending&mrId=507f1f77bcf86cd799439011');

    const pipeline = SampleConversion.aggregate.mock.calls[0][0];
    expect(pipeline[0]).toEqual({
      $match: {
        mrId: { $eq: '507f1f77bcf86cd799439011' },
        conversionStatus: { $eq: 'pending' },
      },
    });
  });

  test('no records at all report a zero rate rather than a division by zero', async () => {
    pageOf([]);
    SampleConversion.aggregate.mockResolvedValue([]);

    const res = await request(app).get('/api/sample-conversions');

    expect(res.body).toMatchObject({ total: 0, totalConverted: 0, conversionRatePercent: 0, hasMore: false });
  });
});
