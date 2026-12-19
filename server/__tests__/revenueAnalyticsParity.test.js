const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Invoice = require('../models/Invoice');
const {
  summariseMonthlyRevenue,
  summariseRevenueByCurrency,
  loadMonthlyRevenue,
  loadRevenueByCurrency,
} = require('../services/revenueAnalyticsService');
const { runWithTenant } = require('../utils/tenantContext');

// Two analytics endpoints read every invoice in a window to build a table of a
// handful of rows. Both reductions are $group now; this compares them against
// the JS they replaced over a real database.
jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = fn => runWithTenant({ firmId }, fn);

const from = new Date('2026-07-01T00:00:00.000Z');
const to = new Date('2026-12-01T00:00:00.000Z');

const documents = () => [
  { invoiceNo: 'S-1', amount: 1000, currency: 'INR', date: new Date('2026-08-10T06:00:00.000Z') },
  { invoiceNo: 'S-2', amount: 500.55, currency: 'INR', date: new Date('2026-08-20T06:00:00.000Z') },
  { invoiceNo: 'S-3', amount: 300, currency: 'USD', date: new Date('2026-08-05T06:00:00.000Z') },
  { invoiceNo: 'S-4', amount: 700, date: new Date('2026-09-02T06:00:00.000Z') },
  { invoiceNo: 'S-5', amount: 250.25, currency: 'INR', date: new Date('2026-09-30T23:00:00.000Z') },
  // excluded: cancelled, draft, purchase, outside the window
  { invoiceNo: 'S-6', amount: 9999, currency: 'INR', status: 'cancelled', date: new Date('2026-08-11T06:00:00.000Z') },
  { invoiceNo: 'S-7', amount: 9999, currency: 'INR', isFinalized: false, date: new Date('2026-08-11T06:00:00.000Z') },
  { invoiceNo: 'P-1', type: 'purchase', amount: 9999, currency: 'INR', date: new Date('2026-08-11T06:00:00.000Z') },
  { invoiceNo: 'S-8', amount: 9999, currency: 'INR', date: new Date('2026-06-30T06:00:00.000Z') },
].map(doc => ({ type: 'sale', isFinalized: true, status: 'finalized', mode: 'regular', ...doc }));

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Invoice.deleteMany({});
  await asFirm(() => Invoice.create(documents().map(doc => ({ ...doc, firmId }))));
});

const WINDOW_FILTER = {
  type: 'sale',
  isFinalized: true,
  status: { $nin: ['Cancelled', 'cancelled'] },
  date: { $gte: from, $lt: to },
};

describe('the revenue aggregations agree with the JS they replaced', () => {
  test('monthly revenue by currency matches row for row', async () => {
    const rows = await Invoice.find(WINDOW_FILTER).lean();
    const expected = summariseMonthlyRevenue(rows);
    const actual = await loadMonthlyRevenue({ from, to });

    expect(actual).toEqual(expected);
  });

  test('revenue by currency matches, keeping the currencies apart', async () => {
    const rows = await Invoice.find(WINDOW_FILTER).lean();
    const expected = summariseRevenueByCurrency(rows);
    const actual = await loadRevenueByCurrency({ from, to });

    expect(actual).toEqual(expected);
    // The schema defaults currency to INR, so the invoice that carries none
    // lands in INR rather than in UNSPECIFIED.
    expect(actual.INR).toBeCloseTo(2450.8, 2);
    expect(actual.USD).toBeCloseTo(300, 2);
  });

  test('the window is half-open, so the boundary invoice is excluded', async () => {
    const actual = await loadMonthlyRevenue({ from, to });
    const months = [...new Set(actual.map(row => row.month))];

    expect(months).toEqual(['2026-08', '2026-09']);
    expect(actual.reduce((sum, row) => sum + row.invoiceCount, 0)).toBe(5);
  });
});
