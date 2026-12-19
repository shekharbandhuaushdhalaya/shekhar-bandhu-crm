const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, _res, next) => next() }));

const Decision = require('../models/Decision');
const DecisionLog = require('../models/DecisionLog');
const InventoryEntry = require('../models/InventoryEntry');
const Product = require('../models/Product');
const StockLedger = require('../models/StockLedger');
const decisionService = require('../services/decisionService');
const { executeDisposal } = require('../services/stockDisposal');
const decisionsRouter = require('../routes/system/decisions');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoReplSet;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);
const warehouseId = new mongoose.Types.ObjectId();
const productId = new mongoose.Types.ObjectId();

const app = express();
app.use(express.json());
app.use((req, _res, next) => runWithTenant({ firmId }, () => {
  req.user = { id: new mongoose.Types.ObjectId().toString(), role: 'storekeeper', name: 'Ravi' };
  next();
}));
app.use('/api/decisions', decisionsRouter);

async function lot(overrides = {}) {
  await Product.create({ _id: productId, name: 'Chyawanprash', sku: 'CHY-1', stockLevel: 40, packing: 10 });
  return InventoryEntry.create({
    warehouseId, warehouseName: 'Main', productId, packing: 10, qtyBoxes: 4,
    qcStatus: 'approved', batchNo: 'EXP-1', expiryDate: new Date('2026-01-01'),
    vendorId: new mongoose.Types.ObjectId(), vendorName: 'Herb Traders',
    purchaseRate: 100, purchaseRateBasis: 'per_box',
    ...overrides,
  });
}

async function disposal(lotDoc, status = 'approved') {
  const decision = await decisionService.createRequest({
    type: 'stock_disposal',
    subjectModel: 'InventoryEntry',
    subjectId: lotDoc._id,
    subjectLabel: 'Chyawanprash · EXP-1',
    amount: 400,
    evidence: { batchNo: 'EXP-1', qtyBoxes: lotDoc.qtyBoxes, options: ['destroy with a witness'] },
  });
  if (status !== 'pending') {
    await Decision.updateOne({ _id: decision._id }, { $set: { status } });
  }
  return Decision.findById(decision._id);
}

beforeAll(async () => {
  // The disposal writes the lot, the ledger row and the decision together, so the test needs
  // a replica set: transactions are what stop a half-written write-off.
  mongoReplSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongoReplSet.getUri());
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongoReplSet.stop();
});

beforeEach(async () => {
  await Promise.all([
    Decision.deleteMany({}), DecisionLog.deleteMany({}), InventoryEntry.deleteMany({}),
    Product.deleteMany({}), StockLedger.deleteMany({}),
  ]);
});

describe('carrying out an approved disposal', () => {
  test('the whole lot goes and the ledger says why', async () => {
    const entry = await asFirm(() => lot());
    const decision = await asFirm(() => disposal(entry));

    const result = await asFirm(() => executeDisposal({
      decisionId: decision._id, reason: 'expired, destroyed with witness', witnessName: 'Suresh',
      actor: { id: new mongoose.Types.ObjectId(), role: 'storekeeper', name: 'Ravi' },
    }));

    expect(result.entry.qtyBoxes).toBe(0);
    const movements = await asFirm(() => StockLedger.find({ type: 'OUT' }).lean());
    expect(movements).toHaveLength(1);
    expect(movements[0].qtyBoxes).toBe(-4);
    expect(movements[0].reference).toBe(`DISPOSAL:${decision._id}`);
    expect(movements[0].note).toMatch(/expired/);
    expect(movements[0].batchNo).toBe('EXP-1');
  });

  test('the decision records that it happened, and who did it', async () => {
    const entry = await asFirm(() => lot());
    const decision = await asFirm(() => disposal(entry));
    const actorId = new mongoose.Types.ObjectId();

    await asFirm(() => executeDisposal({
      decisionId: decision._id, reason: 'expired', actor: { id: actorId, role: 'storekeeper', name: 'Ravi' },
    }));

    const stored = await asFirm(() => Decision.findById(decision._id).lean());
    expect(stored.execution.at).toBeTruthy();
    expect(String(stored.execution.byUserId)).toBe(String(actorId));
    expect(stored.execution.qtyBoxes).toBe(4);
    expect(stored.execution.movementReference).toBe(`DISPOSAL:${decision._id}`);

    const log = await asFirm(() => DecisionLog.findOne({ decisionId: decision._id, action: 'executed' }).lean());
    expect(log.note).toMatch(/4 boxes written off/);
    expect(log.snapshot.reference).toBe(`DISPOSAL:${decision._id}`);
  });

  test('part of a lot can go, and the rest stays', async () => {
    const entry = await asFirm(() => lot({ qtyBoxes: 4 }));
    const decision = await asFirm(() => disposal(entry));
    const result = await asFirm(() => executeDisposal({ decisionId: decision._id, qtyBoxes: 1 }));
    expect(result.entry.qtyBoxes).toBe(3);
    const movements = await asFirm(() => StockLedger.find({ type: 'OUT' }).lean());
    expect(movements[0].qtyBoxes).toBe(-1);
    expect(movements[0].balanceBoxes).toBe(3);
  });

  test('it refuses to take more than the lot holds', async () => {
    const entry = await asFirm(() => lot({ qtyBoxes: 2 }));
    const decision = await asFirm(() => disposal(entry));
    await expect(asFirm(() => executeDisposal({ decisionId: decision._id, qtyBoxes: 5 })))
      .rejects.toMatchObject({ code: 'DISPOSAL_EXCEEDS_LOT' });
    expect((await asFirm(() => InventoryEntry.findById(entry._id).lean())).qtyBoxes).toBe(2);
  });

  test('it refuses an unapproved disposal', async () => {
    const entry = await asFirm(() => lot());
    const decision = await asFirm(() => disposal(entry, 'pending'));
    await expect(asFirm(() => executeDisposal({ decisionId: decision._id })))
      .rejects.toMatchObject({ code: 'DISPOSAL_NOT_APPROVED' });
  });

  test('it refuses an auto-approved disposal: a ceiling did not approve a write-off', async () => {
    const entry = await asFirm(() => lot());
    const decision = await asFirm(() => disposal(entry, 'auto_approved'));
    await expect(asFirm(() => executeDisposal({ decisionId: decision._id })))
      .rejects.toMatchObject({ code: 'DISPOSAL_NOT_APPROVED' });
  });

  test('the same disposal cannot be carried out twice', async () => {
    const entry = await asFirm(() => lot());
    const decision = await asFirm(() => disposal(entry));
    await asFirm(() => executeDisposal({ decisionId: decision._id }));
    await expect(asFirm(() => executeDisposal({ decisionId: decision._id })))
      .rejects.toMatchObject({ code: 'DISPOSAL_ALREADY_EXECUTED' });
    expect(await asFirm(() => StockLedger.countDocuments({ type: 'OUT' }))).toBe(1);
  });

  test('a decision of another type is not a disposal', async () => {
    const entry = await asFirm(() => lot());
    const decision = await asFirm(() => disposal(entry));
    await asFirm(() => Decision.updateOne({ _id: decision._id }, { $set: { type: 'purchase_order' } }));
    await expect(asFirm(() => executeDisposal({ decisionId: decision._id })))
      .rejects.toMatchObject({ code: 'NOT_A_DISPOSAL' });
  });

  test('a lot that has already gone is refused rather than half-written', async () => {
    const entry = await asFirm(() => lot());
    const decision = await asFirm(() => disposal(entry));
    await asFirm(() => InventoryEntry.deleteOne({ _id: entry._id }));
    await expect(asFirm(() => executeDisposal({ decisionId: decision._id })))
      .rejects.toMatchObject({ code: 'DISPOSAL_LOT_MISSING' });
    expect(await asFirm(() => StockLedger.countDocuments({ type: 'OUT' }))).toBe(0);
  });
});

describe('the dispose route', () => {
  test('an approved disposal is carried out over HTTP', async () => {
    const entry = await asFirm(() => lot());
    const decision = await asFirm(() => disposal(entry));

    const response = await asFirm(() => request(app)
      .post(`/api/decisions/${decision._id}/dispose`)
      .send({ reason: 'expired' }));

    expect(response.status).toBe(200);
    expect(response.body.entry.qtyBoxes).toBe(0);
    expect(response.body.decision.execution.byName).toBe('Ravi');
  });

  test('a rejected quantity is a 400 with a code', async () => {
    const entry = await asFirm(() => lot({ qtyBoxes: 2 }));
    const decision = await asFirm(() => disposal(entry));
    const response = await asFirm(() => request(app)
      .post(`/api/decisions/${decision._id}/dispose`)
      .send({ qtyBoxes: 9 }));
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('DISPOSAL_EXCEEDS_LOT');
  });
});
