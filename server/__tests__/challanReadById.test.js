const express = require('express');
const request = require('supertest');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/validate', () => ({ validate: () => (req, res, next) => next() }));
jest.mock('../middleware/requiredIdempotency', () => (req, res, next) => next());
jest.mock('../models/Challan');

const Challan = require('../models/Challan');
const router = require('../routes/sales/challans');

const ID = '507f1f77bcf86cd799439011';

describe('GET /api/challans/:id', () => {
  const app = express();

  beforeAll(() => {
    app.use(express.json());
    app.use('/api/challans', router);
  });

  beforeEach(() => jest.clearAllMocks());

  test('returns the challan the deep link names', async () => {
    Challan.findById.mockReturnValue({ lean: async () => ({ _id: ID, challanNo: 'CH-1' }) });
    const response = await request(app).get(`/api/challans/${ID}`);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ _id: ID, challanNo: 'CH-1' });
    expect(Challan.findById).toHaveBeenCalledWith(ID);
  });

  test('answers 404 for an id that matches no challan', async () => {
    Challan.findById.mockReturnValue({ lean: async () => null });
    const response = await request(app).get(`/api/challans/${ID}`);
    expect(response.status).toBe(404);
    expect(response.body.code).toBe('CHALLAN_NOT_FOUND');
  });

  test('rejects a malformed id before touching the database', async () => {
    const response = await request(app).get('/api/challans/not-an-id');
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_CHALLAN_ID');
    expect(Challan.findById).not.toHaveBeenCalled();
  });

  test('a database failure becomes a hardened 500, not a stack', async () => {
    Challan.findById.mockImplementation(() => { throw new Error('connection reset by peer'); });
    const response = await request(app).get(`/api/challans/${ID}`);
    expect(response.status).toBe(500);
    expect(JSON.stringify(response.body)).not.toMatch(/connection reset by peer/);
  });
});
