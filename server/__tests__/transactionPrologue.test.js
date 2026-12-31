const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, _res, next) => next() }));

const InventoryEntry = require('../models/InventoryEntry');
const Product = require('../models/Product');
const StockLedger = require('../models/StockLedger');
const Warehouse = require('../models/Warehouse');
const inventoryEntriesRouter = require('../routes/inventory/inventory-entries');
const complianceRouter = require('../routes/inventory/compliance');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(120000);

/**
 * Two session-bound commands issued as a transaction's *first* operations both carry
 * `startTransaction`, and mongod answers the loser with
 * 117 "Only servers in a sharded cluster can start a new transaction at the active
 * transaction number". The receipt and write-off endpoints did exactly that and
 * failed on every call; sequencing the prologue fixed them. The source scan keeps a
 * new one from being written, because a mocked transaction cannot reproduce it.
 */

let mongoReplSet;
const firmId = new mongoose.Types.ObjectId();
const warehouseId = new mongoose.Types.ObjectId();
const productId = new mongoose.Types.ObjectId();

const app = express();
app.use(express.json());
app.use((req, _res, next) => runWithTenant({ firmId }, () => {
  req.user = { id: new mongoose.Types.ObjectId().toString(), name: 'Store Officer' };
  next();
}));
app.use('/api/inventory-entries', inventoryEntriesRouter);
app.use('/api/inventory/compliance', complianceRouter);

beforeAll(async () => {
  mongoReplSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongoReplSet.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoReplSet) await mongoReplSet.stop();
});

beforeEach(async () => {
  await Promise.all([Product.deleteMany({}), Warehouse.deleteMany({}), InventoryEntry.deleteMany({}), StockLedger.deleteMany({})]);
  await Warehouse.create({ _id: warehouseId, firmId, name: 'Main Store' });
  await Product.create({ _id: productId, firmId, name: 'Chyawanprash', sku: 'CHY-1', stockLevel: 120, packing: 12 });
});

test('a manual receipt records the entry, the stock and the ledger row', async () => {
  const res = await request(app)
    .post('/api/inventory-entries')
    .set('Idempotency-Key', 'receipt-prologue-1')
    .send({ warehouseId: String(warehouseId), productId: String(productId), qtyBoxes: 2, packing: 12, note: 'Opening stock counted on site' });

  expect(res.body.code).toBeUndefined();
  expect(res.status).toBe(201);

  const entry = await InventoryEntry.findOne({ productId, warehouseId }).lean();
  expect(entry.qtyBoxes).toBe(2);
  expect(entry.warehouseName).toBe('Main Store');

  const product = await Product.findById(productId).lean();
  expect(product.stockLevel).toBe(144);

  const ledger = await StockLedger.findOne({ productId }).lean();
  expect(ledger.type).toBe('IN');
  expect(ledger.qtyBoxes).toBe(2);
});

test.each([12, '12'])('a write-off moves the lot out of stock and writes the ledger row (packing %p)', async (packing) => {
  await InventoryEntry.create({
    firmId, warehouseId, warehouseName: 'Main Store', productId, qtyBoxes: 10, packing: 12,
    qcStatus: 'approved', batchNo: 'B-1', purchaseRate: 100, purchaseRateBasis: 'per_box',
  });

  const res = await request(app)
    .post('/api/inventory/compliance/write-off')
    .set('Idempotency-Key', `writeoff-prologue-${typeof packing}`)
    .send({ productId: String(productId), warehouseId: String(warehouseId), packing, batchNo: 'B-1', qtyBoxes: 1, reason: 'damaged' });

  expect(res.body.code).toBeUndefined();
  expect(res.status).toBe(200);

  const entry = await InventoryEntry.findOne({ productId, batchNo: 'B-1' }).lean();
  expect(entry.qtyBoxes).toBe(9);

  const ledger = await StockLedger.findOne({ type: 'OUT' }).lean();
  expect(ledger.reference).toBe('WRITE-OFF');
  expect(ledger.qtyBoxes).toBe(-1);
});

test('no transaction opens with concurrent session-bound reads', () => {
  const fs = require('fs');
  const path = require('path');
  const walk = (dir, out = []) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', 'coverage', '__tests__', 'scripts'].includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, out);
      else if (entry.name.endsWith('.js')) out.push(full);
    }
    return out;
  };
  const root = path.join(__dirname, '..');
  const files = ['routes', 'services', 'utils', 'middleware', 'src']
    .map((dir) => path.join(root, dir))
    .filter((dir) => fs.existsSync(dir))
    .flatMap((dir) => walk(dir));

  const offenders = [];
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const opener = /withTransaction\(\s*(?:async\s*)?(?:\(\s*(\w+)\s*\)|(\w+))\s*=>\s*\{/g;
    let match;
    while ((match = opener.exec(source))) {
      const sessionVar = match[1] || match[2];
      if (!sessionVar) continue;
      const body = source.slice(match.index, match.index + 6000);
      const firstSession = body.indexOf(`.session(${sessionVar})`);
      if (firstSession === -1) continue;
      const before = body.slice(0, firstSession);
      const lastAll = before.lastIndexOf('Promise.all([');
      if (lastAll === -1 || lastAll < before.lastIndexOf('])')) continue;
      const block = body.slice(lastAll, body.indexOf('])', lastAll) + 2);
      const count = (block.match(new RegExp(`\\.session\\(${sessionVar}\\)`, 'g')) || []).length;
      if (count > 1) offenders.push(`${path.relative(root, file)}:${source.slice(0, match.index + lastAll).split('\n').length}`);
    }
  }

  expect(offenders).toEqual([]);
});
