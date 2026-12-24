const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));

const Challan = require('../models/Challan');
const LedgerAccount = require('../models/LedgerAccount');
const { ACCOUNTS } = require('../migrations/chartOfAccounts');
const cogs = require('../services/cogsService');
const SalesReturn = require('../models/SalesReturn');
const accountingRoutes = require('../routes/accounting');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
let app;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.user = { id: new mongoose.Types.ObjectId().toString() }; next(); });
  app.use('/api/accounting', accountingRoutes);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([Challan.deleteMany({}), SalesReturn.deleteMany({}), LedgerAccount.deleteMany({})]);
  await asFirm(() => LedgerAccount.insertMany(ACCOUNTS.map(account => ({ ...account }))));
});

const seed = async () => {
  await asFirm(() => Challan.create({
    challanNo: 'CH-1',
    challanType: 'sale',
    date: '2026-04-02',
    inventoryPostingStatus: 'posted',
    items: [
      { name: 'Costed', qty: 10, packing: 1, purchaseRate: 100, purchaseRateBasis: 'per_box' },
      { name: 'Uncosted', qty: 4, packing: 1, purchaseRate: 50, purchaseRateBasis: 'unknown' },
    ],
  }));
  await asFirm(() => SalesReturn.create({
    returnNo: 'SR-1',
    status: 'posted',
    postedAt: '2026-04-03',
    customerId: new mongoose.Types.ObjectId(),
    customerName: 'Test customer',
    warehouseId: new mongoose.Types.ObjectId(),
    items: [{
      productId: new mongoose.Types.ObjectId(),
      name: 'Costed', qty: 2, packing: 1, purchaseRate: 100, purchaseRateBasis: 'per_box',
    }],
  }));
};

describe('GET /api/accounting/cogs/shadow-report', () => {
  test('reports what would have posted, without writing a journal', async () => {
    await seed();
    const res = await request(app).get('/api/accounting/cogs/shadow-report?from=2026-04-01&to=2026-04-30');
    expect(res.status).toBe(200);
    expect(res.body.enabled).toBe(false);
    expect(res.body.totals.wouldPostMinor).toBe(100000 - 20000);
    expect(res.body.totals.uncostedLines).toBe(1);
    expect(res.body.rows.map(row => row.document)).toEqual(['CH-1', 'SR-1']);
    expect(res.body.truncated).toBe(false);
  });

  test('ignores documents outside the window', async () => {
    await seed();
    const res = await request(app).get('/api/accounting/cogs/shadow-report?from=2026-05-01&to=2026-05-31');
    expect(res.status).toBe(200);
    expect(res.body.rows).toEqual([]);
  });

  test('refuses an unparseable date', async () => {
    const res = await request(app).get('/api/accounting/cogs/shadow-report?from=not-a-date');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('DATE_INVALID');
  });

  test('refuses a window that runs backwards', async () => {
    const res = await request(app).get('/api/accounting/cogs/shadow-report?from=2026-04-30&to=2026-04-01');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('DATE_INVALID');
  });
});

describe('GET /api/accounting/cogs/status', () => {
  test('reports the flag and its name', async () => {
    const res = await request(app).get('/api/accounting/cogs/status');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      enabled: false,
      flag: 'LEDGER_COGS_ENABLED',
      productionPostingEnabled: false,
      productionFlag: 'LEDGER_PRODUCTION_POSTING_ENABLED',
      safety: 'ok',
      safe: true,
      stocktakePostingEnabled: false,
      stocktakeFlag: 'LEDGER_STOCKTAKE_POSTING_ENABLED',
    });
  });
});

describe('GET /api/accounting/cogs/summary', () => {
  test('projects the cost of sales while the flag is off', async () => {
    await seed();
    const res = await request(app).get('/api/accounting/cogs/summary?from=2026-04-01&to=2026-04-30');
    expect(res.status).toBe(200);
    expect(res.body.basis).toBe('projection');
    expect(res.body.costOfSalesMinor).toBe(80000);
  });

  test('reads the ledger once the flag is on, and agrees with the projection', async () => {
    await seed();
    const projected = await request(app).get('/api/accounting/cogs/summary?from=2026-04-01&to=2026-04-30');
    expect(projected.body.basis).toBe('projection');

    const challan = await asFirm(() => Challan.findOne({ challanNo: 'CH-1' }));
    const salesReturn = await asFirm(() => SalesReturn.findOne({ returnNo: 'SR-1' }));
    await asFirm(() => cogs.postChallanCogs({ challan, enabled: true }));
    await asFirm(() => cogs.postSalesReturnCogs({ salesReturn, enabled: true }));

    const previous = process.env.LEDGER_COGS_ENABLED;
    process.env.LEDGER_COGS_ENABLED = 'true';
    try {
      const ledgerRes = await request(app).get('/api/accounting/cogs/summary?from=2026-04-01&to=2026-04-30');
      expect(ledgerRes.body.basis).toBe('ledger');
      expect(ledgerRes.body.costOfSalesMinor).toBe(projected.body.costOfSalesMinor);
    } finally {
      if (previous === undefined) delete process.env.LEDGER_COGS_ENABLED;
      else process.env.LEDGER_COGS_ENABLED = previous;
    }
  });
});
