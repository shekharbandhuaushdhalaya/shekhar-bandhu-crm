const request = require('supertest');
const express = require('express');
const Payment = require('../models/Payment');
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

describe('Payment period summary API', () => {
  beforeEach(() => {
    jest.spyOn(RolePermission, 'getEffectivePermissions').mockResolvedValue({ permissions: ['*'] });
  });

  afterEach(() => jest.restoreAllMocks());

  it('aggregates active payments inside the requested period and restricts cash-inaccessible users to regular mode', async () => {
    const aggregate = jest.spyOn(Payment, 'aggregate').mockResolvedValue([
      { _id: 'receive', amount: 1200 },
      { _id: 'make', amount: 450 },
    ]);
    const app = createApp(false);

    const response = await request(app)
      .get('/api/payments/summary')
      .query({ startDate: '2026-12-01T00:00:00.000Z', endDate: '2026-12-04T23:59:59.999Z' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ received: 1200, made: 450 });
    expect(aggregate).toHaveBeenCalledWith([
      {
        $match: {
          status: { $ne: 'reversed' },
          date: { $gte: new Date('2026-12-01T00:00:00.000Z'), $lte: new Date('2026-12-04T23:59:59.999Z') },
          mode: 'regular',
        },
      },
      { $group: { _id: '$type', amount: { $sum: '$amount' } } },
    ]);
  });

  it('includes cash payments only for users with cash access', async () => {
    const aggregate = jest.spyOn(Payment, 'aggregate').mockResolvedValue([]);
    const response = await request(createApp(true))
      .get('/api/payments/summary')
      .query({ startDate: '2026-12-01T00:00:00.000Z', endDate: '2026-12-04T23:59:59.999Z' });

    expect(response.status).toBe(200);
    expect(aggregate.mock.calls[0][0][0].$match).not.toHaveProperty('mode');
  });

  it('rejects missing, invalid, or reversed date ranges', async () => {
    const app = createApp(false);
    expect((await request(app).get('/api/payments/summary')).status).toBe(400);
    expect((await request(app).get('/api/payments/summary').query({ startDate: 'not-a-date', endDate: '2026-12-04' })).status).toBe(400);
    expect((await request(app).get('/api/payments/summary').query({ startDate: '2026-12-05', endDate: '2026-12-04' })).status).toBe(400);
  });
});
