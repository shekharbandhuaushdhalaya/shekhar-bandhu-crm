const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, _res, next) => next() }));

const Product = require('../models/Product');
const InventoryEntry = require('../models/InventoryEntry');
const { stockLevelAudit, repairStockLevels } = require('../services/productStockService');
const auditRouter = require('../routes/inventory/stockLevelAudit');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);
const warehouseId = new mongoose.Types.ObjectId();

const app = express();
app.use(express.json());
app.use('/api/inventory/stock-level-audit', auditRouter);

async function product(stockLevel, overrides = {}) {
  return Product.create({ name: 'Chyawanprash', sku: 'CHY-1', packing: 10, stockLevel, minReorder: 20, ...overrides });
}

async function lot(productId, qtyBoxes, packing = 10, extra = {}) {
  return InventoryEntry.create({
    warehouseId, warehouseName: 'Main', productId, packing, qtyBoxes,
    qcStatus: 'approved', marketReleased: true, batchNo: `B-${Math.random()}`,
    ...extra,
  });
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
  await Promise.all([Product.deleteMany({}), InventoryEntry.deleteMany({})]);
});

describe('which unit the cache is in', () => {
  test('a stored figure that matches the lots in boxes is reported as boxes', async () => {
    const p = await asFirm(() => product(3));
    await asFirm(() => lot(p._id, 3, 10));

    const audit = await asFirm(() => stockLevelAudit());
    const row = audit.rows[0];
    expect(row.lotBoxes).toBe(3);
    expect(row.lotPieces).toBe(30);
    expect(row.stored).toBe(3);
    expect(row.verdict).toBe('boxes');
    expect(audit.summary.boxes).toBe(1);
  });

  test('a stored figure that matches the lots in pieces is reported as pieces', async () => {
    const p = await asFirm(() => product(30));
    await asFirm(() => lot(p._id, 3, 10));
    const audit = await asFirm(() => stockLevelAudit());
    expect(audit.rows[0].verdict).toBe('pieces');
  });

  test('a figure matching neither is reported as neither, not rounded into one', async () => {
    const p = await asFirm(() => product(17));
    await asFirm(() => lot(p._id, 3, 10));
    const audit = await asFirm(() => stockLevelAudit());
    expect(audit.rows[0].verdict).toBe('neither');
    expect(audit.drift.map((row) => row.verdict)).toEqual(['neither']);
  });

  test('lots with different packing sizes cannot be summed in boxes, and the audit says so by reporting both', async () => {
    const p = await asFirm(() => product(5));
    await asFirm(() => lot(p._id, 2, 10));
    await asFirm(() => lot(p._id, 3, 4));

    const row = (await asFirm(() => stockLevelAudit())).rows[0];
    expect(row.lotBoxes).toBe(5);
    expect(row.lotPieces).toBe(32);
    expect(row.verdict).toBe('boxes');
  });

  test('a lot whose packing is unknown makes the product ambiguous rather than zero', async () => {
    const p = await asFirm(() => product(0));
    await asFirm(() => lot(p._id, 4, 0));

    const row = (await asFirm(() => stockLevelAudit())).rows[0];
    expect(row.ambiguousLots).toBe(1);
    expect(row.verdict).toBe('ambiguous');
    expect(row.lotPieces).toBe(0);
  });

  test('only approved and market-released stock counts as sellable', async () => {
    const p = await asFirm(() => product(0));
    await asFirm(() => lot(p._id, 2, 10));
    await asFirm(() => lot(p._id, 3, 10, { marketReleased: false }));
    await asFirm(() => lot(p._id, 1, 10, { qcStatus: 'under_test' }));

    const row = (await asFirm(() => stockLevelAudit())).rows[0];
    expect(row.lotPieces).toBe(60);
    expect(row.sellablePieces).toBe(20);
  });
});

describe('repairing the cache from the lots', () => {
  test('a dry run reports the change and writes nothing', async () => {
    const p = await asFirm(() => product(3));
    await asFirm(() => lot(p._id, 3, 10));

    const result = await asFirm(() => repairStockLevels());
    expect(result.applied).toBe(false);
    expect(result.changes).toEqual([expect.objectContaining({ from: 3, to: 30 })]);
    expect((await asFirm(() => Product.findById(p._id).lean())).stockLevel).toBe(3);
  });

  test('apply rewrites the cache in pieces, and a second run finds nothing to do', async () => {
    const p = await asFirm(() => product(3));
    await asFirm(() => lot(p._id, 3, 10));

    const applied = await asFirm(() => repairStockLevels({ apply: true }));
    expect(applied.changed).toBe(1);
    expect((await asFirm(() => Product.findById(p._id).lean())).stockLevel).toBe(30);

    const again = await asFirm(() => repairStockLevels({ apply: true }));
    expect(again.changed).toBe(0);
  });

  test('a product with an unconvertible lot is skipped, never zeroed', async () => {
    const p = await asFirm(() => product(7));
    await asFirm(() => lot(p._id, 4, 0));

    const result = await asFirm(() => repairStockLevels({ apply: true }));
    expect(result.changed).toBe(0);
    expect(result.skipped[0]).toEqual(expect.objectContaining({ reason: 'lot with unknown packing' }));
    expect((await asFirm(() => Product.findById(p._id).lean())).stockLevel).toBe(7);
  });
});

describe('the audit route', () => {
  test('it answers with the summary and the drift rows', async () => {
    const p = await asFirm(() => product(3));
    await asFirm(() => lot(p._id, 3, 10));

    const response = await asFirm(() => request(app).get('/api/inventory/stock-level-audit'));
    expect(response.status).toBe(200);
    expect(response.body.examined).toBe(1);
    expect(response.body.summary.boxes).toBe(1);
  });

  test('an out-of-range limit is a 400 with a code', async () => {
    const response = await asFirm(() => request(app).get('/api/inventory/stock-level-audit?limit=5000'));
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('INVALID_AUDIT_LIMIT');
  });

  test('the repair route is a dry run unless apply is true', async () => {
    const p = await asFirm(() => product(3));
    await asFirm(() => lot(p._id, 3, 10));

    const dry = await asFirm(() => request(app).post('/api/inventory/stock-level-audit/repair').send({}));
    expect(dry.body.applied).toBe(false);
    expect((await asFirm(() => Product.findById(p._id).lean())).stockLevel).toBe(3);

    const applied = await asFirm(() => request(app).post('/api/inventory/stock-level-audit/repair').send({ apply: true }));
    expect(applied.body.changed).toBe(1);
    expect((await asFirm(() => Product.findById(p._id).lean())).stockLevel).toBe(30);
  });
});
