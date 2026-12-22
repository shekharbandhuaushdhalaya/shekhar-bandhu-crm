process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-vendor-tds-jwt-secret-123456789';

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const { runWithTenant } = require('../utils/tenantContext');
const { clearPermissionCache } = require('../middleware/authorize');

const Firm = require('../models/Firm');
const Vendor = require('../models/Vendor');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const SystemSettings = require('../models/SystemSettings');

const tdsTcsRouter = require('../routes/finance/tdsTcs');

const USER_ID = '507f1f77bcf86cd799439011';

let replSet;
let app;
let firm;

function buildApp() {
  const instance = express();
  instance.use(express.json());
  instance.use((req, res, next) => {
    const firmId = req.headers['x-test-firm'];
    if (!firmId) return res.status(401).json({ error: 'x-test-firm header is required' });
    const role = req.headers['x-test-role'] || 'admin';
    req.user = { id: USER_ID, name: 'Finance Head', role, firmRole: role, firmId, canAccessCash: true };
    return runWithTenant({ firmId, userId: USER_ID }, next);
  });
  instance.use('/api/finance', tdsTcsRouter);
  return instance;
}

const asFirm = work => runWithTenant({ firmId: String(firm._id), userId: USER_ID }, work);

function readTds(financialYear) {
  const req = request(app).get('/api/finance/vendor-tds').set('x-test-firm', String(firm._id));
  return financialYear ? req.query({ financialYear }) : req;
}

async function pay(vendor, amount, { date = '2026-01-15', paymentMethod = 'Bank Transfer' } = {}) {
  return Payment.create({
    type: 'make',
    partyType: 'Vendor',
    partyId: vendor._id,
    partyName: vendor.company || vendor.name,
    amount,
    mode: 'regular',
    paymentMethod,
    date: new Date(date),
    status: 'active',
  });
}

async function bill(vendor, { invoiceNo, amount, date = '2026-01-10' }) {
  return Invoice.create({
    type: 'purchase',
    invoiceNo,
    supplierName: vendor.company || vendor.name,
    vendorId: vendor._id,
    amount,
    amountPaid: amount,
    dueDate: new Date(date),
    date: new Date(date),
    mode: 'regular',
    isFinalized: true,
    status: 'paid',
  });
}

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(replSet.getUri());
  app = buildApp();
}, 90000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

beforeEach(async () => {
  await mongoose.connection.dropDatabase();
  await Invoice.syncIndexes();
  clearPermissionCache();
  firm = await Firm.create({ name: 'Shekhar Bandhu', active: true });
});

describe('GET /api/finance/vendor-tds', () => {
  test('reads the year from the ledger: 194C on payments, threshold and all', async () => {
    await asFirm(async () => {
      const contractor = await Vendor.create({ name: 'Shed Repairs', company: 'Shed Repairs', pan: 'AAACS1234A', tdsSection: '194C', deducteeType: 'company' });
      await pay(contractor, 60000);
      await pay(contractor, 90000, { date: '2026-02-15' });
    });

    const response = await readTds('2025-26');

    expect(response.status).toBe(200);
    expect(response.body.financialYear).toBe('2025-26');
    expect(response.body.withheld).toBe(false);
    const row = response.body.rows[0];
    expect(row.vendorName).toBe('Shed Repairs');
    expect(row.section).toBe('194C');
    expect(row.paid).toBe(150000);
    expect(row.rate).toBe(0.02);
    expect(row.deduction).toBe(3000);
    expect(response.body.totals).toMatchObject({ vendors: 1, taxableAmount: 150000, deduction: 3000 });
  });

  test('a payment outside the year is not in it', async () => {
    await asFirm(async () => {
      const contractor = await Vendor.create({ name: 'Shed Repairs', company: 'Shed Repairs', pan: 'AAACS1234A', tdsSection: '194C', deducteeType: 'company' });
      await pay(contractor, 500000, { date: '2025-03-01' }); // FY 2024-25
      await pay(contractor, 25000, { date: '2026-01-15' });
    });

    const response = await readTds('2025-26');

    expect(response.body.rows[0].paid).toBe(25000);
    expect(response.body.rows[0].applicable).toBe(false);
  });

  test('a reversed payment is not money paid', async () => {
    await asFirm(async () => {
      const contractor = await Vendor.create({ name: 'Shed Repairs', company: 'Shed Repairs', pan: 'AAACS1234A', tdsSection: '194C', deducteeType: 'company' });
      await pay(contractor, 60000);
      await Payment.create({
        type: 'make', partyType: 'Vendor', partyId: contractor._id, partyName: 'Shed Repairs',
        amount: 200000, mode: 'regular', paymentMethod: 'Bank Transfer',
        date: new Date('2026-01-20'), status: 'reversed',
      });
    });

    const response = await readTds('2025-26');

    expect(response.body.rows[0].paid).toBe(60000);
    expect(response.body.rows[0].deduction).toBe(1200);
  });

  test('194Q reads invoice value, and refuses until the firm records its own turnover', async () => {
    await asFirm(async () => {
      const supplier = await Vendor.create({ name: 'Bulk Herbs', company: 'Bulk Herbs', pan: 'AAACS9999A', tdsSection: '194Q' });
      await bill(supplier, { invoiceNo: 'P-1', amount: 6000000 });
    });

    const before = await readTds('2025-26');
    expect(before.body.rows[0].purchased).toBe(6000000);
    expect(before.body.rows[0].applicable).toBe(false);
    expect(before.body.rows[0].reason).toMatch(/turnover/);

    await asFirm(() => SystemSettings.create({ key: 'company_config', tdsTcsEnabled: true, previousYearTurnover: 500000000 }));

    const after = await readTds('2025-26');
    expect(after.body.enabled).toBe(true);
    expect(after.body.rows[0].applicable).toBe(true);
    expect(after.body.rows[0].taxableAmount).toBe(1000000);
    expect(after.body.rows[0].deduction).toBe(1000);
  });

  test('a vendor without a section never reaches the schedule', async () => {
    await asFirm(async () => {
      await Vendor.create({ name: 'Stationery', company: 'Stationery', pan: 'AAACS1234A' });
      const contractor = await Vendor.create({ name: 'Shed Repairs', company: 'Shed Repairs', pan: 'AAACS1234A', tdsSection: '194C' });
      await pay(contractor, 200000);
    });

    const response = await readTds('2025-26');

    expect(response.body.rows).toHaveLength(1);
    expect(response.body.rows[0].vendorName).toBe('Shed Repairs');
  });

  test('the biggest deduction leads, and the totals add the rows up', async () => {
    await asFirm(async () => {
      const small = await Vendor.create({ name: 'Small Contractor', company: 'Small Contractor', pan: 'AAACS1111A', tdsSection: '194C', deducteeType: 'non_company' });
      const large = await Vendor.create({ name: 'Large Contractor', company: 'Large Contractor', pan: 'AAACS2222A', tdsSection: '194C' });
      await pay(small, 120000);
      await pay(large, 500000);
    });

    const response = await readTds('2025-26');

    expect(response.body.rows.map(row => row.vendorName)).toEqual(['Large Contractor', 'Small Contractor']);
    expect(response.body.totals.deduction).toBe(11200); // 10,000 at 2% plus 1,200 at 1%
  });

  test('an malformed year label falls back to the current one instead of failing', async () => {
    const response = await readTds('not-a-year');

    expect(response.status).toBe(200);
    expect(response.body.financialYear).toMatch(/^\d{4}-\d{2}$/);
  });

  test('a role without report:view is refused', async () => {
    const response = await request(app)
      .get('/api/finance/vendor-tds')
      .set('x-test-firm', String(firm._id))
      .set('x-test-role', 'store_keeper');

    expect(response.status).toBe(403);
  });
});
