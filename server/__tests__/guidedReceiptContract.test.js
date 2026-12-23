const request = require('supertest');
const express = require('express');

jest.mock('../middleware/authorize', () => ({ authorize: () => (_req, _res, next) => next() }));
jest.mock('../middleware/requiredIdempotency', () => (_req, _res, next) => next());
jest.mock('../services/paymentPostingService', () => ({
  createPaymentAndAllocate: jest.fn(),
  allocateExistingPayment: jest.fn(),
  reversePayment: jest.fn(),
}));
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn().mockResolvedValue(undefined) }));

const { createPaymentAndAllocate } = require('../services/paymentPostingService');
const router = require('../routes/finance/payments');

function createApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { id: 'test-user', name: 'Counter Clerk', role: 'agent', canAccessCash: false };
    next();
  });
  app.use('/api/payments', router);
  return app;
}

/**
 * The payload the simple home's receipt flow builds. It is copied here rather than
 * imported because the client is TypeScript in another package; what this test holds
 * is the agreement between the two, and a change on either side must break it.
 */
const GUIDED_RECEIPT = {
  type: 'receive',
  partyType: 'Customer',
  partyId: '64b7f0c2a1b2c3d4e5f60718',
  partyName: 'Sharma Clinic',
  amount: 750,
  mode: 'regular',
  paymentMethod: 'UPI',
  date: '2026-01-02',
};

describe('the guided receipt the simple home sends', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    createPaymentAndAllocate.mockResolvedValue({ payment: { _id: 'payment-1', ...GUIDED_RECEIPT } });
  });

  test('is accepted as it is built', async () => {
    const response = await request(createApp()).post('/api/payments').send(GUIDED_RECEIPT);

    expect(response.status).toBe(201);
    expect(createPaymentAndAllocate).toHaveBeenCalledTimes(1);
    const [args] = createPaymentAndAllocate.mock.calls[0];
    expect(args.paymentData).toMatchObject({
      type: 'receive',
      partyType: 'Customer',
      partyId: GUIDED_RECEIPT.partyId,
      partyName: 'Sharma Clinic',
      amount: 750,
      mode: 'regular',
      paymentMethod: 'UPI',
    });
  });

  test('is refused when the customer is only a name, which is what the first version sent', async () => {
    const { partyId, ...nameOnly } = GUIDED_RECEIPT;

    const response = await request(createApp()).post('/api/payments').send(nameOnly);

    expect(response.status).toBe(400);
    expect(createPaymentAndAllocate).not.toHaveBeenCalled();
  });

  test('is refused when the amount is zero', async () => {
    const response = await request(createApp()).post('/api/payments').send({ ...GUIDED_RECEIPT, amount: 0 });

    expect(response.status).toBe(400);
  });

  test('is refused when the method is not one of the four the form offers', async () => {
    const response = await request(createApp()).post('/api/payments').send({ ...GUIDED_RECEIPT, paymentMethod: 'Card' });

    expect(response.status).toBe(400);
  });
});
