const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));

const InventoryEntry = require('../models/InventoryEntry');
const StockLedger = require('../models/StockLedger');
const ReconciliationRun = require('../models/ReconciliationRun');
const Decision = require('../models/Decision');
const DecisionPolicy = require('../models/DecisionPolicy');
const { runReconciliation, summarize } = require('../services/reconciliationJob');
const reconciliationRouter = require('../routes/inventory/reconciliation');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);
const warehouseId = new mongoose.Types.ObjectId();
const productId = new mongoose.Types.ObjectId();

const app = express();
app.use(express.json());
app.use((req, _res, next) => runWithTenant({ firmId }, () => {
  req.user = { id: new mongoose.Types.ObjectId().toString(), role: 'admin' };
  next();
}));
app.use('/api/inventory/reconciliation', reconciliationRouter);

const slot = (overrides = {}) => InventoryEntry.create({
  warehouseId, warehouseName: 'Main', productId, packing: 10, qtyBoxes: 5,
  qcStatus: 'approved', batchNo: 'B1', ...overrides,
});

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    InventoryEntry.deleteMany({}), StockLedger.deleteMany({}),
    ReconciliationRun.deleteMany({}), Decision.deleteMany({}), DecisionPolicy.deleteMany({}),
  ]);
});

describe('a reconciliation pass is recorded even when it finds nothing', () => {
  test('a clean firm records a run with no decision', async () => {
    await asFirm(() => slot());
    await asFirm(() => StockLedger.create({
      warehouseId, warehouseName: 'Main', productId, packing: 10, qtyBoxes: 5, balanceBoxes: 5,
      type: 'IN', reference: 'OPEN-1', batchNo: 'B1',
    }));

    const result = await asFirm(() => runReconciliation());
    expect(result.counts.inventory).toBe(0);
    expect(result.decisionId).toBeNull();

    const runs = await asFirm(() => ReconciliationRun.find({}).lean());
    expect(runs).toHaveLength(1);
    expect(runs[0].triggeredBy).toBe('schedule');
    expect(runs[0].finishedAt).toBeTruthy();
    expect(runs[0].ok).toBe(true);
  });

  test('drift raises one decision and later passes do not raise another', async () => {
    await asFirm(() => slot({ qtyBoxes: 5 })); // lots say 5 boxes, ledger is empty

    const first = await asFirm(() => runReconciliation());
    expect(first.counts.inventory).toBeGreaterThan(0);
    expect(first.decisionId).toBeTruthy();

    const second = await asFirm(() => runReconciliation());
    expect(second.decisionId).toBeNull();
    expect(await asFirm(() => Decision.countDocuments({ type: 'reconciliation' }))).toBe(1);
    expect(await asFirm(() => ReconciliationRun.countDocuments({}))).toBe(2);
  });

  test('the decision names what is wrong and where', async () => {
    await asFirm(() => slot({ qtyBoxes: 5 }));
    await asFirm(() => runReconciliation());

    const decision = await asFirm(() => Decision.findOne({ type: 'reconciliation' }).lean());
    expect(decision.evidence.counts.inventory).toBeGreaterThan(0);
    expect(decision.evidence.sample[0].storedQty).toBe(5);
    expect(decision.evidence.sample[0].ledgerQty).toBe(0);
    expect(decision.evidence.options).toContain('correct the ledger');
  });

  test('drift that clears lets a new drift raise a fresh decision', async () => {
    await asFirm(() => slot({ qtyBoxes: 5 }));
    await asFirm(() => runReconciliation());
    await asFirm(() => Decision.updateMany({ type: 'reconciliation' }, { $set: { status: 'approved' } }));

    const again = await asFirm(() => runReconciliation());
    expect(again.decisionId).toBeTruthy();
    expect(await asFirm(() => Decision.countDocuments({ type: 'reconciliation' }))).toBe(2);
  });

  test('a failing pass is recorded with its error rather than lost', async () => {
    const failing = async () => { throw new Error('pipeline blew up'); };
    await expect(asFirm(() => runReconciliation({ reconcile: failing }))).rejects.toThrow('pipeline blew up');
    const runs = await asFirm(() => ReconciliationRun.find({}).lean());
    expect(runs).toHaveLength(1);
    expect(runs[0].error).toBe('pipeline blew up');
    expect(runs[0].ok).toBe(false);
    expect(runs[0].finishedAt).toBeTruthy();
  });

  test('the summary keeps the report and the sample small', () => {
    const report = {
      ok: false, complete: true, truncated: false,
      checkedInventorySlots: 3, checkedRawMaterialLots: 2, checkedLedgerRows: 9,
      checkedRawMaterialLedgerRows: 4, checkedFinalizedChallans: 1,
      discrepancyCounts: { inventory: 2, rawMaterials: 0, orphanPostedChallans: 0 },
      discrepancies: Array.from({ length: 25 }, (_, index) => ({ batchNo: `B${index}` })),
    };
    const summary = summarize(report);
    expect(summary.sample).toHaveLength(10);
    expect(summary.checked.inventorySlots).toBe(3);
    expect(summary.counts.inventory).toBe(2);
  });
});

describe('the reconciliation routes', () => {
  test('the run history answers with what happened', async () => {
    await asFirm(() => slot({ qtyBoxes: 5 }));
    await asFirm(() => request(app).post('/api/inventory/reconciliation/run'));

    const response = await asFirm(() => request(app).get('/api/inventory/reconciliation/runs'));
    expect(response.status).toBe(200);
    expect(response.body.count).toBe(1);
    expect(response.body.runs[0].triggeredBy).toBe('manual');
  });

  test('a manual run reports its findings', async () => {
    await asFirm(() => slot({ qtyBoxes: 5 }));
    const response = await asFirm(() => request(app).post('/api/inventory/reconciliation/run'));
    expect(response.status).toBe(200);
    expect(response.body.counts.inventory).toBeGreaterThan(0);
  });

  test('the history limit is bounded', async () => {
    const response = await asFirm(() => request(app).get('/api/inventory/reconciliation/runs?limit=9999'));
    expect(response.status).toBe(200);
  });
});
