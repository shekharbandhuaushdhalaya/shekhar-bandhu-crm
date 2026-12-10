const request = require('supertest');
const express = require('express');

jest.mock('../models/Customer');
jest.mock('../models/Vendor');
jest.mock('../models/Warehouse');
jest.mock('../models/AuditLog');
jest.mock('../middleware/authorize', () => ({ authorize: () => (_req, _res, next) => next() }));
jest.mock('../middleware/idempotency', () => (_req, _res, next) => next());

const Customer = require('../models/Customer');
const Vendor = require('../models/Vendor');
const Warehouse = require('../models/Warehouse');

const customersRouter = require('../routes/sales/customers');
const vendorsRouter = require('../routes/sales/vendors');
const warehousesRouter = require('../routes/inventory/warehouses');

const PARTY_ID = '507f1f77bcf86cd799439011';

function documentWith(fields) {
  const doc = { ...fields, save: jest.fn().mockResolvedValue(undefined), toObject() { return { ...this }; } };
  return doc;
}

function createApp(router, mountAt) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { id: 'test-user', name: 'Test User', canAccessCash: true };
    next();
  });
  app.use(mountAt, router);
  return app;
}

describe('partial updates keep fields the caller did not send', () => {
  beforeEach(() => jest.clearAllMocks());

  test('PUT /api/customers/:id keeps GSTIN, contact details and balances', async () => {
    const customer = documentWith({
      _id: PARTY_ID,
      name: 'Sunrise Pharmacy',
      company: 'Sunrise Pharmacy',
      gstin: '27AACCP5678E1Z2',
      phone: '9820011122',
      contactPerson: 'R. Kulkarni',
      state: 'Maharashtra',
      paymentTerms: 'Net 15',
      regularBalance: 4200,
      cashBalance: 300,
      partySubType: 'pharmacy',
    });
    Customer.findById.mockResolvedValue(customer);

    const res = await request(createApp(customersRouter, '/api/customers'))
      .put(`/api/customers/${PARTY_ID}`)
      .send({ name: 'Sunrise Pharmacy And Stores' });

    expect(res.status).toBe(200);
    expect(customer.name).toBe('Sunrise Pharmacy And Stores');
    expect(customer.gstin).toBe('27AACCP5678E1Z2');
    expect(customer.phone).toBe('9820011122');
    expect(customer.contactPerson).toBe('R. Kulkarni');
    expect(customer.paymentTerms).toBe('Net 15');
    expect(customer.regularBalance).toBe(4200);
    expect(customer.cashBalance).toBe(300);
    expect(customer.partySubType).toBe('pharmacy');
  });

  test('PUT /api/vendors/:id keeps GSTIN and bank details', async () => {
    const vendor = documentWith({
      _id: PARTY_ID,
      name: 'Herb Roots',
      company: 'Herb Roots Pvt Ltd',
      gstin: '27AAECH9012F1Z9',
      phone: '9820033344',
      paymentTerms: 'Net 45',
    });
    Vendor.findById.mockResolvedValue(vendor);

    const res = await request(createApp(vendorsRouter, '/api/vendors'))
      .put(`/api/vendors/${PARTY_ID}`)
      .send({ name: 'Herb Roots Supply' });

    expect(res.status).toBe(200);
    expect(vendor.name).toBe('Herb Roots Supply');
    expect(vendor.gstin).toBe('27AAECH9012F1Z9');
    expect(vendor.phone).toBe('9820033344');
    expect(vendor.paymentTerms).toBe('Net 45');
  });

  test('PUT /api/warehouses/:id keeps the address when only the name changes', async () => {
    const warehouse = documentWith({
      _id: PARTY_ID,
      name: 'Main Store',
      code: 'WH-01',
      city: 'Nagpur',
      state: 'Maharashtra',
      pincode: '440001',
    });
    Warehouse.findOne.mockResolvedValue(warehouse);

    const res = await request(createApp(warehousesRouter, '/api/warehouses'))
      .put(`/api/warehouses/${PARTY_ID}`)
      .send({ name: 'Main Store (Ground)' });

    expect(res.status).toBe(200);
    expect(warehouse.name).toBe('Main Store (Ground)');
    expect(warehouse.city).toBe('Nagpur');
    expect(warehouse.pincode).toBe('440001');
  });
});
