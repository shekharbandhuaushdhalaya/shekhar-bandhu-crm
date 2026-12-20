process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-customer-pricing-secret-1234567';

const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => {
  const authorize = () => (req, res, next) => next();
  return { authorize, authorizeAny: authorize };
});

const CustomerPricing = require('../models/CustomerPricing');
const Product = require('../models/Product');
const RawMaterial = require('../models/RawMaterial');

let replSet;
let app;
let product;
let material;

const customerId = '507f1f77bcf86cd799439011';

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(replSet.getUri());
  app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = { id: '507f1f77bcf86cd799439012', name: 'Sales Manager' };
    next();
  });
  app.use('/api/customer-pricing', require('../routes/sales/customerPricing'));
  product = await Product.create({ name: 'Chyawanprash 500g', sku: 'CHY-500', price: 260 });
  material = await RawMaterial.create({ name: 'Amla pulp', sku: 'RM-AMLA', unit: 'kg', category: 'Herb' });
}, 90000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

beforeEach(async () => {
  await CustomerPricing.deleteMany({});
});

const upsert = (body, key) => request(app)
  .put(`/api/customer-pricing/${customerId}`)
  .set('Idempotency-Key', key)
  .send(body);

test('a product rule is created once and then updated in place', async () => {
  const created = await upsert({ productId: String(product._id), customRate: 240, discountPercent: 0 }, 'cp-create-key-1');
  expect(created.status).toBe(200);
  expect(created.body.customRate).toBe(240);
  expect(created.body.productId.name).toBe('Chyawanprash 500g');

  const updated = await upsert({ productId: String(product._id), customRate: 225, discountPercent: 5 }, 'cp-update-key-1');
  expect(updated.status).toBe(200);
  expect(updated.body.customRate).toBe(225);
  expect(String(updated.body._id)).toBe(String(created.body._id));
  expect(await CustomerPricing.countDocuments({ customerId })).toBe(1);

  const list = await request(app).get(`/api/customer-pricing/${customerId}`);
  expect(list.status).toBe(200);
  expect(list.body).toHaveLength(1);
  expect(list.body[0].customRate).toBe(225);
});

test('a raw material rule keeps its quantity tiers when the rate is re-saved', async () => {
  const tiers = [{ minQty: 10, discountPercent: 5 }, { minQty: 50, discountPercent: 9 }];
  await upsert({ rawMaterialId: String(material._id), discountPercent: 4, volumeTiers: tiers }, 'cp-rm-key-1');
  const res = await upsert({ rawMaterialId: String(material._id), discountPercent: 6, volumeTiers: tiers }, 'cp-rm-key-2');
  expect(res.status).toBe(200);
  expect(res.body.volumeTiers).toHaveLength(2);
  expect(res.body.rawMaterialId.name).toBe('AMLA PULP'); // the model upper-cases raw material names
});

test('a rule needs an item to attach to', async () => {
  const res = await upsert({ customRate: 100 }, 'cp-noitem-key-1');
  expect(res.status).toBe(400);
  expect(await CustomerPricing.countDocuments({})).toBe(0);
});

test('the delete route removes a rule by item and by rule id', async () => {
  const productRule = await CustomerPricing.create({ customerId, productId: product._id, customRate: 200 });
  const materialRule = await CustomerPricing.create({ customerId, rawMaterialId: material._id, discountPercent: 7 });

  const byItem = await request(app)
    .delete(`/api/customer-pricing/${customerId}/product/${product._id}`)
    .set('Idempotency-Key', 'cp-del-key-1');
  expect(byItem.status).toBe(200);
  expect(await CustomerPricing.findById(productRule._id)).toBeNull();

  const byRuleId = await request(app)
    .delete(`/api/customer-pricing/${customerId}/rule/${materialRule._id}`)
    .set('Idempotency-Key', 'cp-del-key-2');
  expect(byRuleId.status).toBe(200);
  expect(await CustomerPricing.countDocuments({})).toBe(0);
});

test('deleting a rule that is already gone stays a success', async () => {
  const res = await request(app)
    .delete(`/api/customer-pricing/${customerId}/product/${product._id}`)
    .set('Idempotency-Key', 'cp-del-gone-key');
  expect(res.status).toBe(200);
  expect(res.body.message).toBe('Special pricing removed');
});
