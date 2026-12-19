const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Order = require('../models/Order');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const {
  loadDashboardSummary,
  loadSalesAnalytics,
  loadAgentInvoiceTotals,
  summariseCustomers,
  summariseProducts,
  summariseAgentSales,
} = require('../services/salesFlexSummaryService');
const { runWithTenant } = require('../utils/tenantContext');

// The sales dashboard, its analytics table and the commission report each read
// a period of orders, invoices and payments and folded them in Node. Each fold
// is a $group now; this compares the two.
jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = fn => runWithTenant({ firmId }, fn);
const agent = new mongoose.Types.ObjectId();
const start = new Date('2026-11-01T00:00:00.000Z');
const end = new Date('2026-11-30T23:59:59.999Z');

const orderBase = () => ({
  name: 'Clinic', email: 'c@example.com', phone: '9999999999', shippingAddress: 'Pune',
  status: 'pending', items: [], createdAt: new Date('2026-11-05T00:00:00.000Z'),
});

const orders = () => [
  { ...orderBase(), totalAmount: 100, sourcePersonName: 'Asha', sourceType: 'mr' },
  { ...orderBase(), totalAmount: 50, sourcePersonName: 'Asha', sourceType: 'mr' },
  // no person name: falls back to the source type
  { ...orderBase(), totalAmount: 25, mrName: '', sourceType: 'direct' },
  // an empty source type is what the fallback has to survive; the enum rejects
  // "", so the row is written past validation below
  { ...orderBase(), totalAmount: 10, sourceType: '' },
];

const invoices = () => [
  {
    invoiceNo: 'S-1', date: new Date('2026-11-03T00:00:00.000Z'), amount: 1000, customerName: 'Apollo',
    agentId: agent, agentName: 'Asha',
    items: [
      { name: 'Herbal A', rate: 100, qty: 4, freeQty: 1 },
      { name: 'Herbal B', rate: 50, boxes: 2 },
    ],
  },
  {
    invoiceNo: 'S-2', date: new Date('2026-11-04T00:00:00.000Z'), amount: 250.5, customerName: '',
    agentName: '  asha ',
    items: [{ name: 'Herbal A', rate: 100, qty: 1 }],
  },
];

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([Order.deleteMany({}), Invoice.deleteMany({}), Payment.deleteMany({})]);
  await asFirm(async () => {
    await Order.create(orders().filter(doc => doc.sourceType).map(doc => ({ ...doc, firmId })));
    await Order.collection.insertOne({ ...orders().find(doc => !doc.sourceType), firmId });
    await Invoice.create(invoices().map(doc => ({ ...doc, type: 'sale', isFinalized: true, firmId })));
    await Payment.create([
      { type: 'receive', date: new Date('2026-11-06T00:00:00.000Z'), amount: 300, partyType: 'Customer', partyId: agent, partyName: 'Apollo', mode: 'regular', firmId },
      { type: 'receive', date: new Date('2026-11-07T00:00:00.000Z'), amount: 200.25, partyType: 'Customer', partyId: agent, partyName: 'Apollo', mode: 'regular', firmId },
    ]);
  });
});

describe('the sales summary agrees with the JS it replaced', () => {
  test('orders are credited to a person, then a source type, then Direct', async () => {
    const summary = await loadDashboardSummary({ start, end });

    expect(summary.sourceAmounts).toEqual({ Asha: 150, direct: 25, Direct: 10 });
    expect(summary.orderCount).toBe(4);
    expect(summary.sales).toBeCloseTo(1250.5, 9);
    expect(summary.invoiceCount).toBe(2);
    expect(summary.collections).toBeCloseTo(500.25, 9);
  });

  test('the customer and product tables match the reducers', async () => {
    const rows = await Invoice.find({ type: 'sale', isFinalized: true, date: { $gte: start, $lte: end } }).lean();
    const { customers, products } = await loadSalesAnalytics({ from: start, to: end });

    const expectedCustomers = summariseCustomers(rows).sort((a, b) => b.revenue - a.revenue);
    expect(customers.map(row => [row.customer, row.revenue, row.invoices])).toEqual(
      expectedCustomers.map(row => [row.customer, row.revenue, row.invoices])
    );

    const expectedProducts = summariseProducts(rows).sort((a, b) => b.revenue - a.revenue);
    expect(products.map(row => [row.product, row.revenue, row.qty, row.freeQty])).toEqual(
      expectedProducts.map(row => [row.product, row.revenue, row.qty, row.freeQty])
    );
    // A blank customer name is not a customer called "".
    expect(customers.map(row => row.customer).sort()).toEqual(['Apollo', 'Unknown']);
  });

  test('the commission report keys on the agent id, then the typed name', async () => {
    const rows = await Invoice.find({ type: 'sale', isFinalized: true }).lean();
    const expected = summariseAgentSales(rows);
    const actual = await loadAgentInvoiceTotals({ type: 'sale', isFinalized: true });

    expect(actual.map(row => [row.agentId, row.agentName, row.grossInvoicedSales, row.invoiceCount])).toEqual(
      expected.map(row => [row.agentId, row.agentName, row.grossInvoicedSales, row.invoiceCount])
    );
    // Both invoices belong to the same agent: one by id, one by typed name.
    expect(actual).toHaveLength(1);
    expect(actual[0].invoiceCount).toBe(2);
  });
});
