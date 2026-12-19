const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Invoice = require('../models/Invoice');
const { summariseProductMonthSales, loadProductMonthSales } = require('../services/demandForecastService');
const { runWithTenant } = require('../utils/tenantContext');

// The forecast and its backtest read every invoice line in a window to build a
// (product, month) table of boxes. The table is a $unwind + $group now; this
// compares it against the JS it replaced, line shape by line shape.
jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = fn => runWithTenant({ firmId }, fn);

const from = new Date('2026-09-01T00:00:00.000Z');
const to = new Date('2026-12-01T00:00:00.000Z');
const product = new mongoose.Types.ObjectId();
const otherProduct = new mongoose.Types.ObjectId();

const documents = () => [
  {
    invoiceNo: 'S-1',
    date: new Date('2026-11-12T00:00:00.000Z'),
    items: [
      { name: 'Herbal', productId: product, boxes: 4, qty: 400, packing: 100 },
      { name: 'Herbal', productId: product, boxes: 0, qty: 300, packing: 100 },
      { name: 'Herbal', productId: otherProduct, boxes: 6, qty: 600, packing: 100 },
    ],
  },
  {
    invoiceNo: 'S-2',
    date: new Date('2026-11-20T00:00:00.000Z'),
    items: [
      { name: 'Herbal', productId: product, qty: 250, packing: 50 },
      { name: 'Herbal', productId: otherProduct, boxes: '2.5', qty: 250, packing: 100 },
    ],
  },
  // excluded: not finalized, cancelled, outside the window
  { invoiceNo: 'S-4', isFinalized: false, date: new Date('2026-11-01T00:00:00.000Z'), items: [{ name: 'Herbal', productId: product, boxes: 100 }] },
  { invoiceNo: 'S-5', status: 'cancelled', date: new Date('2026-11-01T00:00:00.000Z'), items: [{ name: 'Herbal', productId: product, boxes: 100 }] },
  { invoiceNo: 'S-6', date: new Date('2026-08-31T00:00:00.000Z'), items: [{ name: 'Herbal', productId: product, boxes: 100 }] },
].map(doc => ({ type: 'sale', isFinalized: true, status: 'finalized', mode: 'regular', ...doc }));

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

const LEGACY_INVOICE = {
  type: 'sale',
  isFinalized: true,
  status: 'finalized',
  mode: 'regular',
  invoiceNo: 'S-3',
  date: new Date('2026-10-02T00:00:00.000Z'),
  items: [
    // explicit value is malformed evidence, not a reason to divide instead
    { name: 'Herbal', productId: product, boxes: -2, qty: 10, packing: 10 },
    // zero packing cannot be divided by
    { name: 'Herbal', productId: product, boxes: 0, qty: 10, packing: 0 },
    // a line with no product is not demand for anything
    { name: 'Herbal', productId: null, boxes: 5, qty: 50, packing: 10 },
    { name: 'Herbal', productId: otherProduct, boxes: 0, qty: 90, packing: 30 },
  ],
};

beforeEach(async () => {
  await Invoice.deleteMany({});
  await asFirm(() => Invoice.create(documents().map(doc => ({ ...doc, firmId }))));
  await Invoice.collection.insertOne({ ...LEGACY_INVOICE, firmId });
});

const WINDOW_FILTER = {
  type: 'sale',
  isFinalized: true,
  status: { $nin: ['Cancelled', 'cancelled'] },
  date: { $gte: from, $lt: to },
};

describe('the demand table agrees with the JS it replaced', () => {
  test('every product-month matches the line-by-line derivation', async () => {
    const rows = await Invoice.find(WINDOW_FILTER).lean();
    const expected = summariseProductMonthSales(rows).sort((a, b) => (
      a.productId.localeCompare(b.productId) || a.month.localeCompare(b.month)
    ));
    const actual = await loadProductMonthSales({ from, to });

    expect(actual.map(row => [row.productId, row.month])).toEqual(expected.map(row => [row.productId, row.month]));
    expected.forEach((row, index) => expect(actual[index].boxes).toBeCloseTo(row.boxes, 9));
  });

  test('a zero box count falls back to units over packing, a negative one does not', async () => {
    const actual = await loadProductMonthSales({ from, to });
    const november = actual.filter(row => row.month === '2026-11');

    // 4 explicit + 300/100 derived, then 250/50 derived in the second invoice.
    expect(november.find(row => row.productId === String(product)).boxes).toBeCloseTo(12, 9);
    // 6 explicit + '2.5' as a string.
    expect(november.find(row => row.productId === String(otherProduct)).boxes).toBeCloseTo(8.5, 9);
    // October: -2 explicit contributes nothing, 0/0 cannot be divided.
    expect(actual.find(row => row.month === '2026-10' && row.productId === String(product))).toBeUndefined();
    // October: 90/30 derived.
    expect(actual.find(row => row.month === '2026-10' && row.productId === String(otherProduct)).boxes).toBeCloseTo(3, 9);
  });

  test('the window is half-open and only finalized sales count', async () => {
    const actual = await loadProductMonthSales({ from, to });

    expect([...new Set(actual.map(row => row.month))].sort()).toEqual(['2026-10', '2026-11']);
    expect(actual.reduce((sum, row) => sum + row.boxes, 0)).toBeCloseTo(23.5, 9);
  });
});
