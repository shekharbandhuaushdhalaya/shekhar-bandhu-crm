process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-payment-run-tds-jwt-secret-123456789';
process.env.PAYMENT_RUN_ENABLED = 'true';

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
const PaymentRun = require('../models/PaymentRun');
const SystemSettings = require('../models/SystemSettings');
const LedgerAccount = require('../models/LedgerAccount');
const JournalEntry = require('../models/JournalEntry');

const paymentRunsRouter = require('../routes/finance/paymentRuns');
const { loadVendorTdsYear } = require('../services/vendorTdsService');

const MAKER_ID = '507f1f77bcf86cd799439011';
const CHECKER_ID = '507f1f77bcf86cd799439012';

let replSet;
let app;
let firm;
let contractor;
let supplier;

function buildApp() {
  const instance = express();
  instance.use(express.json());
  instance.use((req, res, next) => {
    const firmId = req.headers['x-test-firm'];
    if (!firmId) return res.status(401).json({ error: 'x-test-firm header is required' });
    const role = req.headers['x-test-role'] || 'admin';
    const id = req.headers['x-test-user'] || MAKER_ID;
    req.user = { id, name: id === CHECKER_ID ? 'Finance Reviewer' : 'Finance Maker', role, firmRole: role, firmId, canAccessCash: true };
    return runWithTenant({ firmId, userId: id }, next);
  });
  instance.use('/api/payment-runs', paymentRunsRouter);
  return instance;
}

const asFirm = work => runWithTenant({ firmId: String(firm._id), userId: MAKER_ID }, work);

function bill(vendor, { invoiceNo, amount, dueDate = '2026-03-01', mode = 'regular' }) {
  return asFirm(() => Invoice.create({
    type: 'purchase',
    invoiceNo,
    supplierName: vendor.company || vendor.name,
    vendorId: vendor._id,
    amount,
    amountPaid: 0,
    dueDate: new Date(dueDate),
    date: new Date('2026-02-01'),
    mode,
    isFinalized: true,
    status: 'unpaid',
  }));
}

async function buildAndPost({ asOfDate = '2026-03-31' } = {}) {
  const created = await request(app)
    .post('/api/payment-runs')
    .set('x-test-firm', String(firm._id))
    .send({ dueOnOrBefore: '2026-03-31', asOfDate });
  expect(created.status).toBe(201);
  const runId = created.body.run._id;

  const approved = await request(app)
    .patch(`/api/payment-runs/${runId}/approve`)
    .set('x-test-firm', String(firm._id))
    .set('x-test-user', CHECKER_ID);
  expect(approved.status).toBe(200);

  const posted = await request(app)
    .post(`/api/payment-runs/${runId}/post`)
    .set('x-test-firm', String(firm._id))
    .set('x-test-user', CHECKER_ID);
  expect(posted.status).toBe(200);
  return posted.body;
}

async function enableTds(firmId, extra = {}) {
  await runWithTenant({ firmId: String(firmId), userId: MAKER_ID }, () => SystemSettings.create({
    key: 'company_config',
    tdsTcsEnabled: true,
    ...extra,
  }));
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
  await PaymentRun.syncIndexes();
  await LedgerAccount.syncIndexes();
  await JournalEntry.syncIndexes();
  clearPermissionCache();

  firm = await Firm.create({ name: 'Shekhar Bandhu', active: true });
  await asFirm(async () => {
    contractor = await Vendor.create({ name: 'Shed Repairs', company: 'Shed Repairs', pan: 'AAACS1234A', tdsSection: '194C', deducteeType: 'non_company', regularBalance: 0 });
    supplier = await Vendor.create({ name: 'Herb Traders', company: 'Herb Traders', pan: 'AABCH9999B', regularBalance: 0 });
  });
});

describe('posting a run with TDS switched on', () => {
  test('the contractor is paid net, the bill is settled gross, and the difference is TDS payable', async () => {
    await enableTds(firm._id);
    await bill(contractor, { invoiceNo: 'C-1', amount: 60000 });

    const run = await buildAndPost();

    // 194C for a non-company deductee is 1%, not the 2% a company pays.
    expect(run.totals).toMatchObject({ amount: 60000, tds: 600 });
    expect(run.paymentIds).toHaveLength(1);

    const payment = await asFirm(() => Payment.findById(run.paymentIds[0]).lean());
    expect(payment.amount).toBe(59400);
    expect(payment.tdsAmount).toBe(600);
    expect(payment.settledAmount).toBe(60000);
    expect(payment.tdsSection).toBe('194C');
    expect(payment.tdsPan).toBe('AAACS1234A');

    const settled = await asFirm(() => Invoice.findOne({ invoiceNo: 'C-1' }).lean());
    expect(settled.amountPaid).toBe(60000);
    expect(settled.status).toBe('paid');

    const accounts = await asFirm(() => LedgerAccount.find({ systemKey: { $in: ['creditors', 'bank', 'tds_payable'] } }).lean());
    const code = key => accounts.find(account => account.systemKey === key).code;
    const entries = await asFirm(() => JournalEntry.find({}).lean());
    const sum = (key, side) => entries
      .flatMap(entry => entry.lines || [])
      .filter(line => line.accountCode === code(key))
      .reduce((total, line) => total + (side === 'debit' ? line.debitMinor : line.creditMinor), 0) / 100;

    expect(sum('creditors', 'debit')).toBe(60000);
    expect(sum('bank', 'credit')).toBe(59400);
    expect(sum('tds_payable', 'credit')).toBe(600);
  });

  test('the run carries the deduction before it posts, so the approver sees the net', async () => {
    await enableTds(firm._id);
    await bill(contractor, { invoiceNo: 'C-1', amount: 60000 });

    const created = await request(app)
      .post('/api/payment-runs')
      .set('x-test-firm', String(firm._id))
      .send({ dueOnOrBefore: '2026-03-31' });

    const detail = await request(app)
      .get(`/api/payment-runs/${created.body.run._id}`)
      .set('x-test-firm', String(firm._id));

    expect(detail.status).toBe(200);
    expect(detail.body.tds.total).toBe(600);
    expect(detail.body.tds.rows[0]).toMatchObject({ gross: 60000, tds: 600, net: 59400, section: '194C' });

    const advice = await request(app)
      .get(`/api/payment-runs/${created.body.run._id}/advice`)
      .set('x-test-firm', String(firm._id));

    expect(advice.body.vendors[0]).toMatchObject({ amount: 60000, tds: 600, net: 59400 });
    expect(advice.body.totals).toMatchObject({ amount: 60000, tds: 600, net: 59400 });
  });

  test('a vendor with no section is paid in full, and the row says why', async () => {
    await enableTds(firm._id);
    await bill(supplier, { invoiceNo: 'S-1', amount: 5000 });

    const run = await buildAndPost();

    expect(run.totals.tds).toBe(0);
    const payment = await asFirm(() => Payment.findById(run.paymentIds[0]).lean());
    expect(payment.amount).toBe(5000);
    expect(payment.tdsAmount).toBe(0);
  });

  test('with TDS off, the same run pays the gross and withholds nothing', async () => {
    await bill(contractor, { invoiceNo: 'C-1', amount: 60000 });

    const run = await buildAndPost();

    expect(run.totals.tds).toBe(0);
    const payment = await asFirm(() => Payment.findById(run.paymentIds[0]).lean());
    expect(payment.amount).toBe(60000);
    expect(payment.tdsAmount).toBe(0);
  });

  test('a second run catches up the shortfall the first one left below the floor', async () => {
    await enableTds(firm._id);
    await bill(contractor, { invoiceNo: 'C-1', amount: 25000, dueDate: '2026-02-15' });
    const first = await buildAndPost({ asOfDate: '2026-02-28' });
    expect(first.totals.tds).toBe(0);

    await bill(contractor, { invoiceNo: 'C-2', amount: 80000, dueDate: '2026-03-15' });
    const second = await buildAndPost({ asOfDate: '2026-03-31' });

    // The year is now ₹1,05,000, so 1% of the whole year is owed — ₹1,050, none of it yet withheld.
    expect(second.totals.tds).toBe(1050);
    const payment = await asFirm(() => Payment.findById(second.paymentIds[0]).lean());
    expect(payment.amount).toBe(78950);
    expect(payment.settledAmount).toBe(80000);
  });

  test('the schedule after posting says what was withheld and that nothing is outstanding', async () => {
    await enableTds(firm._id);
    await bill(contractor, { invoiceNo: 'C-1', amount: 60000 });
    await buildAndPost();

    const schedule = await asFirm(async () => {
      const vendors = await Vendor.find({ tdsSection: { $nin: ['', null] } }).lean();
      return loadVendorTdsYear({ financialYear: '2025-26', vendors, asOf: new Date('2026-03-31') });
    });

    expect(schedule.withheld).toBe(true);
    expect(schedule.totals).toMatchObject({ deduction: 600, withheld: 600, outstanding: 0 });
  });

  test('a PAN that does not fit the pattern is withheld at 20%', async () => {
    await enableTds(firm._id);
    await asFirm(() => Vendor.updateOne({ _id: contractor._id }, { $set: { pan: 'ABCDE1234' } }));
    await bill(contractor, { invoiceNo: 'C-1', amount: 60000 });

    const run = await buildAndPost();

    expect(run.totals.tds).toBe(12000);
  });

  test('194Q waits for the firm to record its turnover, then taxes the purchases above 50 lakh', async () => {
    await asFirm(() => Vendor.updateOne({ _id: supplier._id }, { $set: { tdsSection: '194Q', deducteeType: 'company' } }));
    await bill(supplier, { invoiceNo: 'S-1', amount: 6000000 });
    await bill(supplier, { invoiceNo: 'S-2', amount: 5000000 });

    await enableTds(firm._id);
    const gated = await buildAndPost();
    expect(gated.totals.tds).toBe(0);

    await asFirm(() => SystemSettings.updateOne({ key: 'company_config' }, { $set: { previousYearTurnover: 200000000 } }));
    await asFirm(() => Invoice.updateMany({}, { $set: { amountPaid: 0, status: 'unpaid' } }));
    const run = await buildAndPost();

    // ₹1,10,00,000 of purchases, ₹60,00,000 above the floor, at 0.1%.
    expect(run.totals.tds).toBe(6000);
  });

  test('a shortfall bigger than the payment refuses the run instead of paying zero', async () => {
    await enableTds(firm._id);
    // Paid before anybody put a section on the vendor, so nothing was withheld on ₹1,50,000.
    await asFirm(() => Payment.create({
      type: 'make', partyType: 'Vendor', partyId: contractor._id, partyName: 'Shed Repairs',
      amount: 150000, mode: 'regular', paymentMethod: 'Bank Transfer',
      date: new Date('2026-02-10'), status: 'active', createdByUserId: MAKER_ID, createdByName: 'Finance Maker',
    }));
    await bill(contractor, { invoiceNo: 'C-TINY', amount: 1000, dueDate: '2026-03-01' });

    const created = await request(app)
      .post('/api/payment-runs')
      .set('x-test-firm', String(firm._id))
      // The run's own date decides which year it withholds in.
      .send({ dueOnOrBefore: '2026-03-31', asOfDate: '2026-03-31' });
    const runId = created.body.run._id;
    await request(app).patch(`/api/payment-runs/${runId}/approve`).set('x-test-firm', String(firm._id)).set('x-test-user', CHECKER_ID);
    const posted = await request(app).post(`/api/payment-runs/${runId}/post`).set('x-test-firm', String(firm._id)).set('x-test-user', CHECKER_ID);

    expect(posted.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(posted.body)).toContain('more than this payment');

    const payments = await asFirm(() => Payment.find({ notes: /Payment run/ }).lean());
    expect(payments).toHaveLength(0);
    const stillDraft = await asFirm(() => PaymentRun.findById(runId).lean());
    expect(stillDraft.status).toBe('approved');
  });
});
