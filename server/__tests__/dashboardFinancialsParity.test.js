/**
 * The dashboard's money answers, against the rules the browser used to compute.
 *
 * `services/dashboardFinancialsService` replaced three client helpers and a sum that ran
 * in the screen. The expected numbers below were produced by running those retired
 * helpers over the fixture before they were deleted, so this is a parity test, not a
 * restatement: if the aggregate and the as-of join ever disagree with the rule that was
 * shipped, one of these fails.
 */
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const express = require('express');
const request = require('supertest');

const { runWithTenant } = require('../utils/tenantContext');
const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const {
  dashboardFinancials,
  revenueFor,
  monthlySeries,
  availableFinancialYears,
  stockValueFigures,
} = require('../services/dashboardFinancialsService');
const fixture = require('./fixtures/dashboardFinancials.fixture');

const FIRM = new mongoose.Types.ObjectId();
const OTHER_FIRM = new mongoose.Types.ObjectId();

// Produced by `getDashboardFinancialSummary`, `getMonthlySalesByFinancialYear`,
// `getFinalizedSalesCostEstimate` and the screen's purchase-invoice sum, on this fixture.
const EXPECTED = {
  revenue: { thisMonth: 940, lastMonth: 550, thisQuarter: 1840 },
  monthly: {
    2026: [0, 0, 0, 0, 0, 0, 350, 500, 1000, 0, 0, 0],
    2025: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 700],
  },
  purchaseInvoicesValue: 2315,
  salesCostEstimate: 970,
  netPurchaseCostEstimate: 1345,
};

let server;
let app;

const inTenant = fn => runWithTenant({ firmId: String(FIRM) }, fn);

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { dbName: 'dashboard-financials' });
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});

beforeEach(async () => {
  await Promise.all([Invoice.deleteMany({}), CreditNote.deleteMany({})]);
  await Invoice.insertMany(fixture.sales.map(doc => ({ ...doc, firmId: FIRM })));
  await Invoice.insertMany(fixture.purchases.map(doc => ({ ...doc, firmId: FIRM })));
  await CreditNote.insertMany(fixture.notes.map(doc => ({ ...doc, firmId: FIRM })));
});

describe('revenue and the monthly series', () => {
  test('period revenue matches the retired client rule for every period', async () => {
    for (const [range, expected] of Object.entries(EXPECTED.revenue)) {
      const { revenue } = await inTenant(() => revenueFor(range, fixture.now));
      expect(revenue).toBeCloseTo(expected, 2);
    }
  });

  test('the monthly series matches the retired client rule, April first', async () => {
    for (const [fy, expected] of Object.entries(EXPECTED.monthly)) {
      const { values } = await inTenant(() => monthlySeries(Number(fy)));
      expect(values).toEqual(expected);
    }
  });

  test('every financial year with a finalized sale is offered, newest first', async () => {
    const years = await inTenant(() => availableFinancialYears(fixture.now));
    expect(years).toEqual([2026, 2025]);
  });

  test('an invoice at 00:30 IST on the first of the month belongs to that month', async () => {
    // 2026-12-01T00:30+05:30 is 2026-11-30T19:00Z; the old browser rule read the UTC day
    // only when the browser ran in UTC, and put this invoice in November.
    await Invoice.create({
      firmId: FIRM,
      invoiceNo: 'INV-BOUNDARY',
      type: 'sale',
      isFinalized: true,
      date: new Date('2026-11-30T19:00:00Z'),
      baseAmount: 500,
      amount: 590,
      items: [],
    });

    const thisMonth = await inTenant(() => revenueFor('thisMonth', fixture.now));
    const lastMonth = await inTenant(() => revenueFor('lastMonth', fixture.now));
    expect(thisMonth.revenue).toBeCloseTo(EXPECTED.revenue.thisMonth + 500, 2);
    expect(lastMonth.revenue).toBeCloseTo(EXPECTED.revenue.lastMonth, 2);
  });
});

describe('the stock-value estimate', () => {
  test('purchase value, sold cost and the net figure match the retired client rule', async () => {
    const figures = await inTenant(() => stockValueFigures());
    expect(figures.purchaseInvoicesValue).toBeCloseTo(EXPECTED.purchaseInvoicesValue, 2);
    expect(figures.salesCostEstimate).toBeCloseTo(EXPECTED.salesCostEstimate, 2);
    expect(figures.netPurchaseCostEstimate).toBeCloseTo(EXPECTED.netPurchaseCostEstimate, 2);
  });

  test('a purchase made after the sale never prices it', async () => {
    // Product C was first bought on 12 December, after its only sale on 5 October.
    await Invoice.deleteMany({ type: 'sale', _id: fixture.sales[6]._id });
    const figures = await inTenant(() => stockValueFigures());
    expect(figures.salesCostEstimate).toBeCloseTo(EXPECTED.salesCostEstimate, 2);

    await Invoice.create({ ...fixture.sales[6], firmId: FIRM });
    const withSale = await inTenant(() => stockValueFigures());
    expect(withSale.salesCostEstimate).toBeCloseTo(EXPECTED.salesCostEstimate, 2);
  });
});

describe('another firm is invisible to every measure', () => {
  test('a second firm\'s invoices and notes change nothing', async () => {
    await Invoice.insertMany(fixture.sales.map(doc => ({ ...doc, _id: new mongoose.Types.ObjectId(), firmId: OTHER_FIRM })));
    await Invoice.insertMany(fixture.purchases.map(doc => ({ ...doc, _id: new mongoose.Types.ObjectId(), firmId: OTHER_FIRM })));
    await CreditNote.insertMany(fixture.notes.map(doc => ({ ...doc, _id: new mongoose.Types.ObjectId(), firmId: OTHER_FIRM })));

    const payload = await inTenant(() => dashboardFinancials({ range: 'thisQuarter', fy: 2026, now: fixture.now }));
    expect(payload.revenue).toBeCloseTo(EXPECTED.revenue.thisQuarter, 2);
    expect(payload.monthly.values).toEqual(EXPECTED.monthly[2026]);
    expect(payload.salesCostEstimate).toBeCloseTo(EXPECTED.salesCostEstimate, 2);
  });
});

describe('GET /api/dashboard/financials', () => {
  beforeAll(() => {
    // Only the permission gate is stubbed: the model, the pipelines and the paging are real.
    const authorizePath = require.resolve('../middleware/authorize');
    require.cache[authorizePath] = {
      id: authorizePath,
      filename: authorizePath,
      loaded: true,
      exports: {
        authorize: () => (_req, _res, next) => next(),
        getRolePermissions: async () => ({}),
      },
    };
    const router = require('../routes/analytics/dashboard');
    app = express();
    app.use((req, _res, next) => {
      req.user = { id: 'user-1', firmId: String(FIRM), role: 'admin' };
      next();
    });
    app.use('/api/dashboard', router);
  });

  const get = query => inTenant(() => request(app).get(`/api/dashboard/financials${query}`));

  test('answers the whole overview payload in one request', async () => {
    const res = await get('?range=thisQuarter&fy=2026');
    expect(res.status).toBe(200);
    // The route reads the real clock, so this compares the two answers for *today*; the parity
    // with the retired client helper is the fixture-dated test above. Pinning the number here
    // made the suite fail on the first day of a quarter, when the fixture holds no sales.
    const { revenue } = await inTenant(() => revenueFor('thisQuarter'));
    expect(res.body.revenue).toBeCloseTo(revenue, 2);
    expect(res.body.monthly).toEqual({ fy: 2026, values: EXPECTED.monthly[2026], availableFys: [2026, 2025] });
    expect(res.body.netPurchaseCostEstimate).toBeCloseTo(EXPECTED.netPurchaseCostEstimate, 2);
    expect(res.body.hasSales).toBe(true);
    expect(res.body.range.id).toBe('thisQuarter');
  });

  test('defaults to this month and the current financial year', async () => {
    const res = await get('');
    expect(res.status).toBe(200);
    expect(res.body.range.id).toBe('thisMonth');
  });

  test('rejects a period it does not answer and a malformed financial year', async () => {
    expect((await get('?range=lastDecade')).status).toBe(400);
    expect((await get('?range=lastDecade')).body.code).toBe('INVALID_DASHBOARD_RANGE');
    expect((await get('?fy=26')).status).toBe(400);
    expect((await get('?fy=26')).body.code).toBe('INVALID_DASHBOARD_FY');
  });
});
