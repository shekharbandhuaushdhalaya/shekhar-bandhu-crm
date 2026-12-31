const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));
jest.mock('../middleware/idempotency', () => (req, res, next) => next());
jest.mock('../utils/withTransaction', () => ({ withTransaction: (fn) => fn(null) }));
jest.mock('../utils/auditLogger', () => ({ logAction: jest.fn().mockResolvedValue(undefined) }));

const { runWithTenant } = require('../utils/tenantContext');
const Warehouse = require('../models/Warehouse');
const Product = require('../models/Product');
const InventoryEntry = require('../models/InventoryEntry');
const StockLedger = require('../models/StockLedger');
const router = require('../routes/inventory/inventory-entries');

let mongoServer;
let app;
let warehouseId;
let productId;
const firmId = new mongoose.Types.ObjectId();

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.user = { id: String(new mongoose.Types.ObjectId()), name: 'Store Officer', firmId: String(firmId) }; next(); });
  app.use('/api/inventory-entries', router);
}, 30000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([Warehouse.deleteMany({}), Product.deleteMany({}), InventoryEntry.deleteMany({}), StockLedger.deleteMany({})]);
  const ctx = { firmId: String(firmId), userId: 'u1' };
  await runWithTenant(ctx, async () => {
    const w = await Warehouse.create({ name: 'Finished Goods', code: 'FG' });
    const p = await Product.create({ name: 'Chyawanprash 500g', sku: 'CHY-500', packing: 1, mrp: 250 });
    warehouseId = String(w._id);
    productId = String(p._id);
  });
});

const receipt = (overrides = {}) => ({
  warehouseId,
  warehouseName: 'Finished Goods',
  productId,
  qtyBoxes: 5,
  packing: 1,
  ...overrides,
});

describe('manual stock receipt contract', () => {
  test('a receipt with a note is accepted and writes the ledger row', async () => {
    const res = await request(app).post('/api/inventory-entries').send(receipt({ note: 'GRN-1234 received from the vendor' }));

    expect(res.status).toBe(201);
    expect(res.body.qtyBoxes).toBe(5);
    const ledger = await StockLedger.find({}).lean();
    expect(ledger).toHaveLength(1);
    expect(ledger[0].note).toBe('GRN-1234 received from the vendor');
  });

  test('a receipt with neither a reference nor a note is refused', async () => {
    const res = await request(app).post('/api/inventory-entries').send(receipt());

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVENTORY_RECEIPT_SOURCE_REQUIRED');
  });
});

describe('manual stock adjustment contract', () => {
  test('an adjustment with a reason moves the balance', async () => {
    const created = await request(app).post('/api/inventory-entries').send(receipt({ note: 'Opening count for the shelf' }));
    expect(created.status).toBe(201);

    const res = await request(app)
      .put(`/api/inventory-entries/${created.body._id}`)
      .send({ qtyBoxes: 3, type: 'ADJUSTMENT', note: 'Cycle count correction' });

    expect(res.status).toBe(200);
    expect(res.body.qtyBoxes).toBe(3);
  });

  test('an adjustment without a reason is refused', async () => {
    const created = await request(app).post('/api/inventory-entries').send(receipt({ note: 'Opening count for the shelf' }));

    const res = await request(app)
      .put(`/api/inventory-entries/${created.body._id}`)
      .send({ qtyBoxes: 3, type: 'ADJUSTMENT' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVENTORY_ADJUSTMENT_REASON_REQUIRED');
  });
});
