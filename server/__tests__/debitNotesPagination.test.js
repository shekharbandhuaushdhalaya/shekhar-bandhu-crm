const request = require('supertest');
const express = require('express');

jest.mock('../models/DebitNote');
jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, res, next) => {
    req.user = { id: 'usr1', role: 'admin', permissions: ['invoice:view'] };
    next();
  },
}));

const DebitNote = require('../models/DebitNote');
const router = require('../routes/finance/debitNotes');

function query(result) {
  const q = {
    sort: jest.fn(() => q),
    skip: jest.fn(() => q),
    limit: jest.fn(() => q),
    lean: jest.fn(() => Promise.resolve(result)),
  };
  return q;
}

const app = express();
app.use('/api/debit-notes', router);

describe('GET /api/debit-notes pagination', () => {
  beforeEach(() => jest.clearAllMocks());

  test('keeps the legacy array response when pagination is not requested', async () => {
    const q = query([{ _id: 'd1' }, { _id: 'd2' }]);
    DebitNote.find.mockReturnValue(q);
    const response = await request(app).get('/api/debit-notes');

    expect(response.status).toBe(200);
    expect(response.body).toEqual([{ _id: 'd1' }, { _id: 'd2' }]);
    expect(q.skip).not.toHaveBeenCalled();
    expect(q.limit).not.toHaveBeenCalled();
    expect(DebitNote.countDocuments).not.toHaveBeenCalled();
  });

  test('returns a filtered page and total when page/limit is requested', async () => {
    const filter = { status: { $eq: 'open' } };
    const q = query([{ _id: 'd2' }]);
    DebitNote.find.mockReturnValue(q);
    DebitNote.countDocuments.mockResolvedValue(26);
    const response = await request(app).get('/api/debit-notes?status=open&page=2&limit=10');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      items: [{ _id: 'd2' }],
      total: 26,
      page: 2,
      limit: 10,
      totalPages: 3,
    });
    expect(DebitNote.find).toHaveBeenCalledWith(filter);
    expect(DebitNote.countDocuments).toHaveBeenCalledWith(filter);
    expect(q.skip).toHaveBeenCalledWith(10);
    expect(q.limit).toHaveBeenCalledWith(10);
    expect(q.sort).toHaveBeenCalledWith({ date: -1 });
  });

  test('rejects malformed pagination without querying the database', async () => {
    const response = await request(app).get('/api/debit-notes?page=0');
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_PAGINATION');
    expect(DebitNote.find).not.toHaveBeenCalled();
  });

  test('uses safe defaults and the route-specific maximum when only limit is supplied', async () => {
    const q = query([]);
    DebitNote.find.mockReturnValue(q);
    DebitNote.countDocuments.mockResolvedValue(0);
    const response = await request(app).get('/api/debit-notes?limit=25');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ total: 0, page: 1, limit: 25, totalPages: 0 });
    expect(q.skip).toHaveBeenCalledWith(0);
    expect(q.limit).toHaveBeenCalledWith(25);
  });
});
