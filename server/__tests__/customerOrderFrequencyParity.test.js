const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Order = require('../models/Order');
const { loadCustomerOrderFrequency } = require('../services/customerOrderFrequencyService');
const { runWithTenant } = require('../utils/tenantContext');

// "Which customers ordered less this month than they used to" was counted by
// reading four months of orders. It is a count per customer now.
jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = fn => runWithTenant({ firmId }, fn);
const since = new Date('2026-08-01T00:00:00.000Z');
const until = new Date('2027-01-01T00:00:00.000Z');
const currentMonthStart = new Date('2026-12-01T00:00:00.000Z');
const customerId = new mongoose.Types.ObjectId();

const base = () => ({
  name: 'Clinic', email: 'c@example.com', phone: '9999999999', shippingAddress: 'Pune',
  status: 'pending', items: [], totalAmount: 10,
});

// The JS this replaced, kept verbatim as the spec.
function countByHand(orders, currentStart) {
  const map = {};
  orders.forEach(order => {
    const key = order.customerId
      ? String(order.customerId)
      : (order.email || order.phone || order.name || '').trim().toLowerCase();
    if (!key) return;
    if (!map[key]) map[key] = { name: order.name || 'Customer', currentMonth: 0, pastTotal: 0 };
    const orderDate = new Date(order.createdAt);
    if (orderDate >= currentStart) map[key].currentMonth++;
    else map[key].pastTotal++;
  });
  return map;
}

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Order.deleteMany({});
  await asFirm(async () => {
    const valid = [
      // a known customer, by id
      { ...base(), customerId, name: 'Apollo', createdAt: new Date('2026-10-02T00:00:00.000Z') },
      { ...base(), customerId, name: 'Apollo', createdAt: new Date('2026-11-02T00:00:00.000Z') },
      { ...base(), customerId, name: 'Apollo', createdAt: new Date('2026-12-02T00:00:00.000Z') },
      // no id, keyed by the typed email
      { ...base(), customerId: null, email: ' Walk@Example.com ', name: 'Walk', createdAt: new Date('2026-09-05T00:00:00.000Z') },
      // cancelled: not counted at all
      { ...base(), customerId, name: 'Apollo', status: 'cancelled', createdAt: new Date('2026-11-09T00:00:00.000Z') },
      // before the window
      { ...base(), customerId, name: 'Apollo', createdAt: new Date('2026-07-01T00:00:00.000Z') },
    ];
    await Order.create(valid);
    // An order with no email cannot pass validation, but the fallback has to
    // survive one: the phone is the identifier when the email is blank.
    await Order.collection.insertOne({
      ...base(), customerId: null, email: '', phone: '8888888888', name: 'Phone',
      createdAt: new Date('2026-12-03T00:00:00.000Z'), firmId,
    });
  });
});

describe('customer order frequency agrees with the loop it replaced', () => {
  test('counts this month against the prior three, per customer key', async () => {
    const rows = await Order.find({
      createdAt: { $gte: since, $lt: until },
      status: { $nin: ['cancelled', 'Cancelled'] },
    }).lean();
    const expected = countByHand(rows, currentMonthStart);

    const actual = await loadCustomerOrderFrequency({ since, until, currentMonthStart });
    const byKey = Object.fromEntries(actual.map(row => [row.key, row]));

    expect(Object.keys(byKey).sort()).toEqual(Object.keys(expected).sort());
    for (const key of Object.keys(expected)) {
      expect(byKey[key]).toMatchObject({
        currentMonth: expected[key].currentMonth,
        pastTotal: expected[key].pastTotal,
      });
    }
  });

  test('an empty email is not a customer identifier', async () => {
    const actual = await loadCustomerOrderFrequency({ since, until, currentMonthStart });
    const byKey = Object.fromEntries(actual.map(row => [row.key, row]));

    expect(byKey['8888888888']).toBeDefined();
    expect(byKey['']).toBeUndefined();
    expect(byKey[String(customerId)]).toMatchObject({ currentMonth: 1, pastTotal: 2 });
  });
});
