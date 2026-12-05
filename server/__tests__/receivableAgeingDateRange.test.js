const request = require('supertest');
const express = require('express');
const paymentsRouter = require('../routes/finance/payments');
const Invoice = require('../models/Invoice');
const RolePermission = require('../models/RolePermission');

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  req.user = { id: 'test-user', role: 'admin', permissions: ['payment:view'] };
  next();
});
app.use('/api/payments', paymentsRouter);

describe('Receivable ageing invoice date filters', () => {
  beforeEach(() => {
    jest.spyOn(RolePermission, 'getEffectivePermissions').mockResolvedValue({ permissions: ['*'] });
  });

  afterEach(() => jest.restoreAllMocks());

  it('rejects incomplete, invalid and reversed date ranges before reading invoices', async () => {
    const findSpy = jest.spyOn(Invoice, 'find');
    const incomplete = await request(app).get('/api/payments/ageing?from=2026-12-01');
    const invalid = await request(app).get('/api/payments/ageing?from=not-a-date&to=2026-12-04');
    const reversed = await request(app).get('/api/payments/ageing?from=2026-12-05&to=2026-12-04');

    expect(incomplete.status).toBe(400);
    expect(invalid.status).toBe(400);
    expect(reversed.status).toBe(400);
    expect(incomplete.body.code).toBe('INVALID_DATE_RANGE');
    expect(invalid.body.code).toBe('INVALID_DATE_RANGE');
    expect(reversed.body.code).toBe('INVALID_DATE_RANGE');
    expect(findSpy).not.toHaveBeenCalled();
  });

  it('filters finalized unpaid sale invoices by issue date while preserving today-based ageing', async () => {
    const from = '2026-12-01T00:00:00.000Z';
    const to = '2026-12-04T19:00:00.000Z';
    const lean = jest.fn().mockResolvedValue([]);
    const sort = jest.fn().mockReturnValue({ lean });
    const findSpy = jest.spyOn(Invoice, 'find').mockReturnValue({ sort });

    const response = await request(app)
      .get(`/api/payments/ageing?page=1&limit=50&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);

    expect(response.status).toBe(200);
    expect(findSpy).toHaveBeenCalledWith({
      type: 'sale',
      isFinalized: true,
      status: { $nin: ['paid', 'cancelled', 'Cancelled'] },
      date: { $gte: new Date(from), $lte: new Date(to) },
    });
    expect(response.body.summary.totalOutstanding).toBe(0);
    expect(response.body.customers).toEqual([]);
  });
});
