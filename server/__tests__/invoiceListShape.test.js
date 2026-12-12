const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Invoice = require('../models/Invoice');
// Registering the model the list query populates.
require('../models/Doctor');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn().mockResolvedValue(undefined) }));

const invoiceRoutes = require('../routes/sales/invoices');

let mongoServer;
let app;

const saleInvoice = (invoiceNo, overrides = {}) => ({
  invoiceNo,
  type: 'sale',
  amount: 1000,
  customerName: 'Varanasi Ayurveda Stores',
  mode: 'regular',
  date: new Date('2026-01-05'),
  ...overrides,
});

describe('invoice list response shape', () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());

    app = express();
    app.use(express.json());
    app.use('/api/invoices', invoiceRoutes);
  }, 30000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await Invoice.deleteMany({});
    await Invoice.create([
      saleInvoice('INV-001'),
      saleInvoice('INV-002'),
      saleInvoice('INV-003'),
      saleInvoice('PO-001', { type: 'purchase', customerName: 'Herb Supplier' }),
    ]);
  });

  it('answers with a bare array when no page is requested', async () => {
    const res = await request(app).get('/api/invoices/sales');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(3);
    expect(res.body.map(invoice => invoice.type)).toEqual(['sale', 'sale', 'sale']);
  });

  it('answers with the pagination envelope when a page is requested', async () => {
    const res = await request(app).get('/api/invoices/sales?page=1&limit=2');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2 });
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data.every(invoice => invoice.type === 'sale')).toBe(true);
  });

  it('caps the page size at 100 so one request cannot pull an unbounded page', async () => {
    const res = await request(app).get('/api/invoices/sales?page=1&limit=5000');

    expect(res.status).toBe(200);
    expect(res.body.limit).toBe(100);
  });

  it('treats a non-numeric page as unpaginated rather than failing', async () => {
    const res = await request(app).get('/api/invoices/sales?page=abc');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('rejects an unknown mode filter instead of silently ignoring it', async () => {
    const res = await request(app).get('/api/invoices/sales?mode=whatever');

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/mode/i);
  });

  it('never mixes purchase invoices into the sales list', async () => {
    const res = await request(app).get('/api/invoices/purchases');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].invoiceNo).toBe('PO-001');
  });
});
