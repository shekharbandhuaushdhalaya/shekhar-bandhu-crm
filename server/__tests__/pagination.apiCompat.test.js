const request = require('supertest');
const express = require('express');

jest.mock('../models/SalesReturn');
jest.mock('../models/MrExpense');
jest.mock('../models/MrDailyLog');
jest.mock('../models/MrVisit');
jest.mock('../models/Quotation');
jest.mock('../services/salesReturnService', () => ({
  createSalesReturn: jest.fn(), postSalesReturn: jest.fn(), reverseSalesReturn: jest.fn(), dispositionSalesReturnItem: jest.fn(),
}));
jest.mock('../middleware/requiredIdempotency', () => (req, res, next) => next());
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn() }));
jest.mock('../middleware/authorize', () => ({
  authorize: () => (req, res, next) => {
    req.user = { id: 'usr1', _id: 'usr1', role: 'admin', permissions: ['salesreturn:view', 'mr:view'] };
    next();
  },
}));

const SalesReturn = require('../models/SalesReturn');
const MrExpense = require('../models/MrExpense');
const MrDailyLog = require('../models/MrDailyLog');
const MrVisit = require('../models/MrVisit');
const Quotation = require('../models/Quotation');
const salesReturnsRouter = require('../routes/sales/salesReturns');
const medicalRepsRouter = require('../routes/crm/medicalReps');
const quotationsRouter = require('../routes/sales/quotations');

// Chainable stand-in for a Mongoose query.
function chain(result) {
  const c = {
    sort: jest.fn(() => c), skip: jest.fn(() => c), limit: jest.fn(() => c),
    populate: jest.fn(() => c), lean: jest.fn(() => Promise.resolve(result)),
  };
  return c;
}

const app = express();
app.use(express.json());
app.use('/api/sales-returns', salesReturnsRouter);
app.use('/api/medical-reps', medicalRepsRouter);
app.use('/api/quotations', quotationsRouter);

const OID = '507f1f77bcf86cd799439011';

describe('GET /api/sales-returns stays backwards compatible', () => {
  beforeEach(() => jest.clearAllMocks());

  test('without page/limit it returns the plain array (old frontends keep working)', async () => {
    SalesReturn.find.mockReturnValue(chain([{ _id: 'r1' }, { _id: 'r2' }]));
    const res = await request(app).get('/api/sales-returns');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(2);
  });

  test('with page/limit it returns the paginated shape', async () => {
    SalesReturn.find.mockReturnValue(chain([{ _id: 'r1' }]));
    SalesReturn.countDocuments.mockResolvedValue(31);
    const res = await request(app).get('/api/sales-returns?page=2&limit=10');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ items: [{ _id: 'r1' }], total: 31, page: 2, limit: 10, totalPages: 4 });
  });

  test('rejects unknown status and malformed id filters', async () => {
    expect((await request(app).get('/api/sales-returns?status=bogus')).status).toBe(400);
    expect((await request(app).get('/api/sales-returns?customerId=not-an-id')).status).toBe(400);
  });

  test('operator-style query keys never reach the database filter', async () => {
    SalesReturn.find.mockReturnValue(chain([]));
    const res = await request(app).get(`/api/sales-returns?challanId[$ne]=${OID}`);
    expect(res.status).toBe(200);
    const filter = SalesReturn.find.mock.calls[0][0];
    expect(filter.challanId).toBeUndefined();
    expect(JSON.stringify(filter)).not.toContain('$ne');
  });
});

describe('GET /api/medical-reps/:mrId/expenses keeps its filter, approver names and legacy limit', () => {
  beforeEach(() => jest.clearAllMocks());

  test('applies a string status filter and populates the approver', async () => {
    const q = chain([{ _id: 'e1' }]);
    MrExpense.find.mockReturnValue(q);
    const res = await request(app).get('/api/medical-reps/507f1f77bcf86cd799439034/expenses?status=pending');
    expect(res.status).toBe(200);
    expect(MrExpense.find).toHaveBeenCalledWith(expect.objectContaining({ mrId: '507f1f77bcf86cd799439034', status: { $eq: 'pending' } }));
    expect(q.populate).toHaveBeenCalledWith('approvedBy', 'name');
  });

  test('ignores an operator-object status so it cannot inject a query', async () => {
    MrExpense.find.mockReturnValue(chain([]));
    await request(app).get('/api/medical-reps/507f1f77bcf86cd799439034/expenses?status[$ne]=x');
    const filter = MrExpense.find.mock.calls[0][0];
    expect(filter.status).toBeUndefined();
  });

  test('un-paginated calls keep the old 100-row default and return an array', async () => {
    const q = chain([{ _id: 'e1' }]);
    MrExpense.find.mockReturnValue(q);
    const res = await request(app).get('/api/medical-reps/507f1f77bcf86cd799439034/expenses');
    expect(Array.isArray(res.body)).toBe(true);
    expect(q.limit).toHaveBeenCalledWith(100);
  });

  test('paginated calls return the paginated shape', async () => {
    const q = chain([{ _id: 'e1' }]);
    MrExpense.find.mockReturnValue(q);
    MrExpense.countDocuments.mockResolvedValue(45);
    const res = await request(app).get('/api/medical-reps/507f1f77bcf86cd799439034/expenses?page=2&limit=20');
    expect(res.body).toMatchObject({ total: 45, page: 2, limit: 20, totalPages: 3 });
    expect(q.skip).toHaveBeenCalledWith(20);
    expect(q.limit).toHaveBeenCalledWith(20);
  });
});

describe('GET /api/medical-reps/:mrId/attendance and /visits keep legacy limits', () => {
  beforeEach(() => jest.clearAllMocks());

  test('un-paginated attendance keeps its 50-row default', async () => {
    const q = chain([{ _id: 'a1' }]);
    MrDailyLog.find.mockReturnValue(q);
    const res = await request(app).get('/api/medical-reps/507f1f77bcf86cd799439034/attendance');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(q.limit).toHaveBeenCalledWith(50);
  });

  test('un-paginated visits keep their 100-row default', async () => {
    const q = chain([{ _id: 'v1' }]);
    MrVisit.find.mockReturnValue(q);
    const res = await request(app).get('/api/medical-reps/507f1f77bcf86cd799439034/visits');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(q.limit).toHaveBeenCalledWith(100);
  });
});

describe('GET /api/quotations applies the mode filter used by the admin screen', () => {
  beforeEach(() => jest.clearAllMocks());

  test('filters paginated results by the selected mode', async () => {
    Quotation.find.mockReturnValue(chain([{ _id: 'q1', mode: 'pakka' }]));
    Quotation.countDocuments.mockResolvedValue(1);
    const res = await request(app).get('/api/quotations?filter=pakka&page=1&limit=20');
    expect(res.status).toBe(200);
    expect(Quotation.find).toHaveBeenCalledWith({ mode: { $eq: 'pakka' } });
    expect(res.body).toMatchObject({ items: [{ _id: 'q1', mode: 'pakka' }], total: 1, page: 1, limit: 20 });
  });


  test('escapes quotation search text before building the MongoDB filter', async () => {
    Quotation.find.mockReturnValue(chain([]));
    Quotation.countDocuments.mockResolvedValue(0);
    await request(app).get('/api/quotations?search=.*&page=1&limit=20');
    const filter = Quotation.find.mock.calls[0][0];
    expect(filter.$or[0].quotationNo.$regex).toBe('\\.\\*');
  });

  test('rejects an unsupported quotation mode', async () => {
    const res = await request(app).get('/api/quotations?filter=unknown');
    expect(res.status).toBe(400);
    expect(Quotation.find).not.toHaveBeenCalled();
  });
});
