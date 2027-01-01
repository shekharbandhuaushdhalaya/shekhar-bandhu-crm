const request = require('supertest');
const express = require('express');
const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');
const RolePermission = require('../models/RolePermission');
const paymentRouter = require('../routes/finance/payments');

function createApp(canAccessCash = false) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = { id: 'test-user', role: 'admin', permissions: ['payment:view'], canAccessCash };
    next();
  });
  app.use('/api/payments', paymentRouter);
  return app;
}

describe('Payment allocation reconciliation API', () => {
  beforeEach(() => {
    jest.spyOn(RolePermission, 'getEffectivePermissions').mockResolvedValue({ permissions: ['*'] });
  });

  afterEach(() => jest.restoreAllMocks());

  // The route reads through `utils/pageThrough`, which clones the query and takes a page at
  // a time; this answers the chain so the paging code itself is exercised.
  function pagedQuery(pages) {
    const remaining = [...pages];
    const query = {};
    for (const method of ['select', 'sort', 'limit', 'where', 'gt']) query[method] = jest.fn(() => query);
    query.clone = jest.fn(() => query);
    query.lean = jest.fn(async () => remaining.shift() || []);
    return query;
  }

  it('pages the allocation evidence and reports it without exposing invoice or party details', async () => {
    const payment = {
      _id: '507f1f77bcf86cd799439011', status: 'active', amount: 100, unallocatedAmount: 25,
      allocations: [{ invoiceId: '507f1f77bcf86cd799439022', amountApplied: 75 }]
    };
    const paymentFind = jest.spyOn(Payment, 'find').mockReturnValue(pagedQuery([[payment]]));
    const invoiceFind = jest.spyOn(Invoice, 'find').mockReturnValue(pagedQuery([[{
      _id: '507f1f77bcf86cd799439022',
      payments: [{ paymentId: payment._id, amountApplied: 75 }]
    }]]));

    const response = await request(createApp(false))
      .get('/api/payments/reconciliation')
      .query({ startDate: '2026-12-01T00:00:00.000Z', endDate: '2026-12-04T23:59:59.999Z' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      reconciled: true, paymentCount: 1, invoiceCount: 1, discrepancyCount: 0,
      totals: { paymentAmount: 100, allocatedAmount: 75, unallocatedAmount: 25 },
      discrepancies: []
    });
    expect(response.body).not.toHaveProperty('partyName');
    expect(paymentFind).toHaveBeenCalledWith({
      status: { $ne: 'reversed' },
      date: { $gte: new Date('2026-12-01T00:00:00.000Z'), $lte: new Date('2026-12-04T23:59:59.999Z') },
      mode: 'regular'
    });
    expect(invoiceFind).toHaveBeenCalledWith({ _id: { $in: [payment.allocations[0].invoiceId] } });
  });

  it('rejects invalid ranges before querying financial records', async () => {
    const paymentFind = jest.spyOn(Payment, 'find');
    const response = await request(createApp(true))
      .get('/api/payments/reconciliation')
      .query({ startDate: 'bad', endDate: '2026-12-04' });

    expect(response.status).toBe(400);
    expect(paymentFind).not.toHaveBeenCalled();
  });
});
