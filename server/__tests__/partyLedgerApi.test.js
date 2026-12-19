const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (_req, _res, next) => next() }));

const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const CreditNote = require('../models/CreditNote');
const Customer = require('../models/Customer');
const { runWithTenant } = require('../utils/tenantContext');
const router = require('../routes/finance/payments');

// The parity test proves the statement the pipeline builds; this proves the route
// still serves it: same shape, same party block, and the rejections in front of it.
jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const customerId = new mongoose.Types.ObjectId();
const asFirm = fn => runWithTenant({ firmId }, fn);

let app;
beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = express();
  app.use((req, _res, next) => {
    req.user = { id: String(new mongoose.Types.ObjectId()), role: 'admin', firmId: String(firmId), canAccessCash: true };
    next();
  });
  app.use('/api/payments', router);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([Invoice.deleteMany({}), Payment.deleteMany({}), CreditNote.deleteMany({}), Customer.deleteMany({})]);
  await asFirm(() => Customer.create({ _id: customerId, name: 'Acharya Pharmacy', company: 'Acharya Pharmacy' }));
});

const seed = async () => {
  const invoice = await asFirm(() => Invoice.create({
    invoiceNo: 'INV-1', type: 'sale', customerId, customerName: 'Acharya Pharmacy',
    amount: 1000, isFinalized: true, status: 'finalized', mode: 'regular',
    date: new Date('2026-01-10T00:00:00.000Z'),
  }));
  await asFirm(() => Payment.create({
    invoiceId: invoice._id, invoiceNo: 'INV-1', type: 'receive', partyType: 'Customer',
    partyId: customerId, partyName: 'Acharya Pharmacy', amount: 400, status: 'active',
    mode: 'regular', referenceNo: 'UTR-1', date: new Date('2026-01-20T00:00:00.000Z'),
  }));
};

describe('GET /api/payments/ledger/:partyType/:partyId', () => {
  test('serves the statement with the party block and the running balance', async () => {
    await seed();
    const response = await asFirm(() => request(app).get(`/api/payments/ledger/Customer/${customerId}`));

    expect(response.status).toBe(200);
    expect(response.body.party).toEqual({ id: String(customerId), name: 'Acharya Pharmacy' });
    expect(response.body).toMatchObject({
      partyType: 'Customer', openingBalance: 0, periodDebit: 1000, periodCredit: 400,
      closingBalance: 600, total: 2, page: 1, limit: 50, totalPages: 1,
    });
    expect(response.body.entries.map(entry => [entry.documentNo, entry.balance])).toEqual([
      ['INV-1', 1000], ['UTR-1', 600],
    ]);
  });

  test('rejects an unknown party type before touching the database', async () => {
    const response = await asFirm(() => request(app).get(`/api/payments/ledger/Supplier/${customerId}`));
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_PARTY_TYPE');
  });

  test('rejects half a date range', async () => {
    const response = await asFirm(() => request(app).get(`/api/payments/ledger/Customer/${customerId}`).query({ from: '2026-01-01' }));
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_DATE_RANGE');
  });

  test('rejects a page size the statement cannot serve', async () => {
    const response = await asFirm(() => request(app).get(`/api/payments/ledger/Customer/${customerId}`).query({ limit: '500' }));
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_PAGINATION');
  });

  test('answers 404 when the party does not exist', async () => {
    const missing = new mongoose.Types.ObjectId();
    const response = await asFirm(() => request(app).get(`/api/payments/ledger/Customer/${missing}`));
    expect(response.status).toBe(404);
    expect(response.body.code).toBe('PARTY_NOT_FOUND');
  });
});
