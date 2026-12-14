const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Invoice = require('../models/Invoice');
const Vendor = require('../models/Vendor');
const { runWithTenant } = require('../utils/tenantContext');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../utils/withTransaction', () => ({ withTransaction: jest.fn(work => work(null)) }));

const invoiceRoutes = require('../routes/sales/invoices');
const { finalizePurchaseInvoice } = require('../services/invoicePostingService');

const FIRM_ID = '64b0000000000000000000aa';
const OTHER_FIRM_ID = '64b0000000000000000000bb';

let mongoServer;
let app;

const purchaseBody = (overrides = {}) => ({
  supplierName: 'Varanasi Herbal Supplies',
  amount: 5000,
  date: '2026-02-10',
  items: [{ name: 'Ashwagandha 500mg', quantity: 10, rate: 500, amount: 5000 }],
  ...overrides,
});

describe('purchase invoice payment state', () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());

    app = express();
    app.use(express.json());
    app.use((req, _res, next) => runWithTenant({ firmId: FIRM_ID }, next));
    app.use('/api/invoices', invoiceRoutes);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    await Invoice.deleteMany({});
    await Vendor.deleteMany({});
  });

  test('create strips payment state supplied by the client', async () => {
    const response = await request(app)
      .post('/api/invoices/purchases')
      .send(purchaseBody({
        status: 'paid',
        amountPaid: 5000,
        payments: [{ amount: 5000, method: 'cash', date: '2026-02-10' }],
        sourceDocType: 'grn',
        sourceDocId: '64b0000000000000000000cc',
        _id: '64b0000000000000000000dd',
      }));

    expect(response.status).toBe(201);

    const stored = await Invoice.findById(response.body._id).lean();
    expect(stored.amountPaid).toBe(0);
    expect(stored.status).toBe('unpaid');
    expect(stored.payments).toHaveLength(0);
    expect(stored.sourceDocType).toBe('');
    expect(stored.sourceDocId ?? '').toBe('');
    expect(stored.isFinalized).toBe(false);
    expect(stored.type).toBe('purchase');
    expect(String(stored.firmId)).toBe(FIRM_ID);
    expect(stored._id.toString()).not.toBe('64b0000000000000000000dd');
  });

  test('a supplied firmId never becomes the document tenant', async () => {
    const response = await request(app)
      .post('/api/invoices/purchases')
      .send(purchaseBody({ firmId: OTHER_FIRM_ID }));

    expect(response.status).toBe(201);
    const stored = await Invoice.findById(response.body._id).lean();
    expect(String(stored.firmId)).toBe(FIRM_ID);
  });

  test('create still accepts the supplier invoice number', async () => {
    const response = await request(app)
      .post('/api/invoices/purchases')
      .send(purchaseBody({ invoiceNo: 'SUP-2026-0042' }));

    expect(response.status).toBe(201);
    const stored = await Invoice.findById(response.body._id).lean();
    expect(stored.invoiceNo).toBe('SUP-2026-0042');
  });

  test('create keeps ignoring prototype pollution keys', async () => {
    const response = await request(app)
      .post('/api/invoices/purchases')
      .send(purchaseBody({ '__proto__': { polluted: true }, 'meta.evil': 'x' }));

    expect(response.status).toBe(201);
    const stored = await Invoice.findById(response.body._id).lean();
    expect(stored.polluted).toBeUndefined();
    expect(stored.meta).toBeUndefined();
    expect({}.polluted).toBeUndefined();
  });

  test('finalize rejects a draft that already carries payment state', async () => {
    const draft = await Invoice.create({
      type: 'purchase',
      invoiceNo: 'LEGACY-1',
      supplierName: 'Varanasi Herbal Supplies',
      amount: 5000,
      amountPaid: 5000,
      status: 'paid',
      isFinalized: false,
      mode: 'regular',
    });

    await expect(finalizePurchaseInvoice(draft._id)).rejects.toMatchObject({
      code: 'INVOICE_PAYMENT_STATE_INCONSISTENT',
    });

    const after = await Invoice.findById(draft._id).lean();
    expect(after.isFinalized).toBe(false);
  });

  test('finalize rejects a draft carrying payment records', async () => {
    const draft = await Invoice.create({
      type: 'purchase',
      invoiceNo: 'LEGACY-2',
      supplierName: 'Varanasi Herbal Supplies',
      amount: 5000,
      payments: [{ amount: 1000, method: 'cash', date: new Date('2026-02-01') }],
      isFinalized: false,
      mode: 'regular',
    });

    await expect(finalizePurchaseInvoice(draft._id)).rejects.toMatchObject({
      code: 'INVOICE_PAYMENT_STATE_INCONSISTENT',
    });
  });
});
