const request = require('supertest');
const express = require('express');

jest.mock('../models/Payment');
jest.mock('../models/Invoice');
jest.mock('../models/CreditNote');
jest.mock('../models/Customer');
jest.mock('../models/Vendor');
jest.mock('../middleware/authorize', () => ({ authorize: () => (_req, _res, next) => next() }));

const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const Customer = require('../models/Customer');
const Vendor = require('../models/Vendor');
const router = require('../routes/finance/payments');

function query(value) {
  return {
    select: jest.fn().mockReturnThis(),
    clone: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    gt: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(value),
  };
}

function createApp(canAccessCash = true) {
  const app = express();
  app.use((req, _res, next) => {
    req.user = { id: 'test-user', permissions: ['payment:view'], canAccessCash };
    next();
  });
  app.use('/api/payments', router);
  return app;
}

describe('party balance reconciliation API', () => {
  beforeEach(() => jest.clearAllMocks());

  test('returns aggregate all-time balance results without party or document identifiers', async () => {
    Customer.find.mockReturnValue(query([{ _id: 'customer-secret', regularBalance: 60, cashBalance: 0 }]));
    Vendor.find.mockReturnValue(query([]));
    Invoice.find.mockReturnValue(query([
      { _id: 'invoice-secret', type: 'sale', customerId: 'customer-secret', amount: 100, mode: 'regular', isFinalized: true },
    ]));
    Payment.find.mockReturnValue(query([
      { partyType: 'Customer', partyId: 'customer-secret', type: 'receive', amount: 30, mode: 'regular', status: 'active' },
    ]));
    CreditNote.find.mockReturnValue(query([
      { partyType: 'Customer', partyId: 'customer-secret', type: 'credit_note', totalAmount: 10, invoiceId: 'invoice-secret', status: 'finalized' },
    ]));

    const response = await request(createApp(true)).get('/api/payments/reconciliation/party-balances');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      reconciled: true, checkedPartyCount: 1, discrepancyCount: 0,
      orphanReferenceCount: 0, invalidAmountCount: 0, cashChecksSkipped: false, discrepancies: [],
    });
    expect(JSON.stringify(response.body)).not.toContain('customer-secret');
    expect(JSON.stringify(response.body)).not.toContain('invoice-secret');
  });

  test('skips cash checks for users without cash access', async () => {
    Customer.find.mockReturnValue(query([{ _id: 'customer-secret', regularBalance: 0, cashBalance: 999 }]));
    Vendor.find.mockReturnValue(query([]));
    Invoice.find.mockReturnValue(query([
      { _id: 'cash-invoice', type: 'sale', customerId: 'customer-secret', amount: 20, mode: 'cash', isFinalized: true },
    ]));
    Payment.find.mockReturnValue(query([]));
    CreditNote.find.mockReturnValue(query([]));

    const response = await request(createApp(false)).get('/api/payments/reconciliation/party-balances');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ reconciled: true, cashChecksSkipped: true, discrepancyCount: 0 });
  });
});
