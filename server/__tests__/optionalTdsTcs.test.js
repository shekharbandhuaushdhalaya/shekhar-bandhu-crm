process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-optional-tds-tcs-jwt-secret-123456789';

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const { runWithTenant } = require('../utils/tenantContext');
const { clearPermissionCache } = require('../middleware/authorize');

const Firm = require('../models/Firm');
const Customer = require('../models/Customer');
const Challan = require('../models/Challan');
const Invoice = require('../models/Invoice');
const SystemSettings = require('../models/SystemSettings');
const User = require('../models/User');
const UserFirm = require('../models/UserFirm');

const invoicesRouter = require('../routes/sales/invoices');
const financeRouter = require('../routes/finance/tdsTcs');
const systemRouter = require('../routes/system/system');

const USER_ID = '507f1f77bcf86cd799439011';

let replSet;
let app;
let firm;
let customer;

function buildApp() {
  const instance = express();
  instance.use(express.json());
  instance.use((req, res, next) => {
    const firmId = req.headers['x-test-firm'];
    if (!firmId) return res.status(401).json({ error: 'x-test-firm header is required' });
    const role = req.headers['x-test-role'] || 'admin';
    const id = req.headers['x-test-user'] || USER_ID;
    req.user = { id, name: 'Test Admin', role, firmRole: role, firmId, canAccessCash: true };
    return runWithTenant({ firmId, userId: id }, next);
  });
  instance.use('/api/invoices', invoicesRouter);
  instance.use('/api/finance', financeRouter);
  instance.use('/api/system', systemRouter);
  return instance;
}

const asFirm = work => runWithTenant({ firmId: String(firm._id), userId: USER_ID }, work);

// The audit entry is written after the response, so the request promise resolving first is
// the design, not a bug: poll for it instead of racing it.
async function waitFor(read, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() > deadline) return null;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}

// ₹60 Lakh of history: enough that the next invoice crosses the ₹50 Lakh 206C(1H) threshold.
async function seedCrossedThreshold() {
  await asFirm(async () => {
    for (const [index, amount] of [3000000, 3000000].entries()) {
      await Invoice.create({
        type: 'sale',
        invoiceNo: `PRIOR-${index}`,
        customerId: customer._id,
        customerName: customer.name,
        amount,
        isFinalized: true,
        date: new Date('2026-04-10'),
      });
    }
  });
}

async function draftSaleInvoice(amount) {
  const challan = await asFirm(() => Challan.create({
    challanNo: `CH-${amount}`,
    challanType: 'sale',
    status: 'finalized',
    inventoryPostingStatus: 'posted',
    customerId: customer._id,
    partyName: customer.name,
    amount,
    items: [{ name: 'Chyawanprash 500g', qty: 1, boxes: 1, packing: 1, rate: amount }],
  }));

  return asFirm(() => Invoice.create({
    type: 'sale',
    invoiceNo: `SALE-${amount}`,
    customerId: customer._id,
    customerName: customer.name,
    amount,
    date: new Date('2026-05-01'),
    sourceDocType: 'Challan',
    sourceDocId: challan._id,
    items: [{ name: 'Chyawanprash 500g', qty: 1, boxes: 1, packing: 1, rate: amount }],
  }));
}

function finalize(invoiceId) {
  return request(app)
    .patch(`/api/invoices/sales/${invoiceId}/finalize`)
    .set('x-test-firm', String(firm._id))
    .send({});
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
  customer = await asFirm(() => Customer.create({ name: 'Gupta Medical Store', regularBalance: 0 }));
});

describe('TDS and TCS are optional', () => {
  test('a firm that has not turned them on gets no TCS added, even past the threshold', async () => {
    await seedCrossedThreshold();
    const draft = await draftSaleInvoice(100000);

    const response = await finalize(draft._id);

    expect(response.status).toBe(200);
    expect(response.body.amount).toBe(100000);
    expect(response.body.tcsApplicable).toBe(false);
    expect(response.body.tcsAmount).toBe(0);

    const saved = await asFirm(() => Invoice.findById(draft._id).lean());
    expect(saved.amount).toBe(100000);
    expect(saved.tcsAmount).toBe(0);
  });

  test('a firm that turned them on gets the 0.1% it asked for', async () => {
    await asFirm(() => SystemSettings.create({ key: 'company_config', tdsTcsEnabled: true }));
    await seedCrossedThreshold();
    const draft = await draftSaleInvoice(100000);

    const response = await finalize(draft._id);

    expect(response.status).toBe(200);
    expect(response.body.tcsApplicable).toBe(true);
    expect(response.body.tcsAmount).toBe(100);
    expect(response.body.amount).toBe(100100);
  });

  test('the threshold still applies when the firm has them on', async () => {
    await asFirm(() => SystemSettings.create({ key: 'company_config', tdsTcsEnabled: true }));
    const draft = await draftSaleInvoice(100000);

    const response = await finalize(draft._id);

    expect(response.status).toBe(200);
    expect(response.body.tcsAmount).toBe(0);
    expect(response.body.amount).toBe(100000);
  });

  test('the summary says whether the module is on, and keeps whatever history exists', async () => {
    await asFirm(() => Invoice.create({
      type: 'sale',
      invoiceNo: 'LEGACY-TCS',
      customerId: customer._id,
      customerName: customer.name,
      amount: 500100,
      tcsApplicable: true,
      tcsAmount: 100,
      isFinalized: true,
      date: new Date('2026-05-02'),
    }));

    const off = await request(app)
      .get('/api/finance/tds-tcs-summary')
      .set('x-test-firm', String(firm._id));
    expect(off.status).toBe(200);
    expect(off.body.enabled).toBe(false);
    expect(JSON.stringify(off.body)).toContain('100');

    await asFirm(() => SystemSettings.create({ key: 'company_config', tdsTcsEnabled: true }));

    const on = await request(app)
      .get('/api/finance/tds-tcs-summary')
      .set('x-test-firm', String(firm._id));
    expect(on.body.enabled).toBe(true);
  });

  test('the switch is saved through the company settings route and audited', async () => {
    const user = await User.create({ name: 'Test Admin', email: 'admin@example.com', password: 'hash', role: 'admin' });
    await UserFirm.create({ userId: user._id, firmId: firm._id, role: 'admin', active: true });
    const token = jwt.sign(
      { id: user._id.toString(), name: 'Test Admin', role: 'admin', firmId: firm._id.toString() },
      process.env.JWT_SECRET,
    );

    const saved = await request(app)
      .put('/api/system/settings')
      .set('x-test-firm', String(firm._id))
      .set('Authorization', `Bearer ${token}`)
      .send({ firmName: 'Shekhar Bandhu', tdsTcsEnabled: true });

    expect(saved.status).toBe(200);
    expect(saved.body.tdsTcsEnabled).toBe(true);

    const stored = await asFirm(() => SystemSettings.findOne({ key: 'company_config' }).lean());
    expect(stored.tdsTcsEnabled).toBe(true);

    const entry = await waitFor(() => mongoose.connection
      .collection('auditlogs')
      .findOne({ action: 'UPDATE_SYSTEM_SETTINGS' }));
    expect(entry).not.toBeNull();
  });
});
