const request = require('supertest');
const express = require('express');
const mongoose = require('mongoose');
const Payment = require('../models/Payment');
const RolePermission = require('../models/RolePermission');
const paymentRouter = require('../routes/finance/payments');

function createApp(canAccessCash = false) {
  const app = express();
  app.use((req, res, next) => {
    req.user = { id: 'test-user', role: 'admin', permissions: ['payment:view'], canAccessCash };
    next();
  });
  app.use('/api/payments', paymentRouter);
  return app;
}

describe('Exact payment source lookup', () => {
  beforeEach(() => {
    jest.spyOn(RolePermission, 'getEffectivePermissions').mockResolvedValue({ permissions: ['*'] });
  });

  afterEach(() => jest.restoreAllMocks());

  it('returns the exact payment record for an authorized user', async () => {
    const id = new mongoose.Types.ObjectId();
    const payment = { _id: id, partyType: 'Customer', amount: 750, mode: 'regular' };
    const findById = jest.spyOn(Payment, 'findById').mockReturnValue({ lean: jest.fn().mockResolvedValue(payment) });

    const response = await request(createApp(false)).get(`/api/payments/${id}`);

    expect(response.status).toBe(200);
    expect(response.body.amount).toBe(750);
    expect(findById).toHaveBeenCalledWith(id.toString());
  });

  it('does not disclose cash payment records without cash access', async () => {
    const id = new mongoose.Types.ObjectId();
    jest.spyOn(Payment, 'findById').mockReturnValue({
      lean: jest.fn().mockResolvedValue({ _id: id, amount: 750, mode: 'cash' }),
    });

    const response = await request(createApp(false)).get(`/api/payments/${id}`);

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('PAYMENT_NOT_FOUND');
  });

  it('rejects malformed IDs before querying the database', async () => {
    const findById = jest.spyOn(Payment, 'findById');

    const response = await request(createApp(false)).get('/api/payments/not-an-object-id');

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_PAYMENT_ID');
    expect(findById).not.toHaveBeenCalled();
  });
});
