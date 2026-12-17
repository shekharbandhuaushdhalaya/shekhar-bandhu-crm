const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, res, next) => next() }));

const AutomationRule = require('../models/AutomationRule');
const Decision = require('../models/Decision');
const DecisionPolicy = require('../models/DecisionPolicy');
const InventoryEntry = require('../models/InventoryEntry');
const automationRules = require('../services/automationRules');
const expiryWatch = require('../services/rules/expiryWatch');
const automationRouter = require('../routes/system/automation');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);
const NOW = new Date('2026-06-01T00:00:00.000Z');
const inDays = (days) => new Date(NOW.getTime() + days * 24 * 3600 * 1000);

const app = express();
app.use(express.json());
app.use((req, _res, next) => runWithTenant({ firmId }, () => {
  req.user = { id: new mongoose.Types.ObjectId().toString(), role: 'admin' };
  next();
}));
app.use('/api/automation', automationRouter);

let lotCounter = 0;
function lot(overrides = {}) {
  lotCounter += 1;
  return {
    warehouseId: new mongoose.Types.ObjectId(),
    warehouseName: 'Main',
    productId: new mongoose.Types.ObjectId(),
    packing: 10,
    qtyBoxes: 5,
    batchNo: `B-${lotCounter}`,
    qcStatus: 'approved',
    expiryDate: inDays(30),
    purchaseRate: 100,
    purchaseRateBasis: 'per_box',
    ...overrides,
  };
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
  await Promise.all([
    AutomationRule.deleteMany({}),
    Decision.deleteMany({}),
    DecisionPolicy.deleteMany({}),
    InventoryEntry.deleteMany({}),
  ]);
});

describe('the expiry watch raises one decision per lot inside the window', () => {
  test('a lot inside the window is raised, a lot beyond it is left alone', async () => {
    await asFirm(() => InventoryEntry.create([
      lot({ expiryDate: inDays(20), batchNo: 'SOON' }),
      lot({ expiryDate: inDays(200), batchNo: 'LATER' }),
    ]));
    const summary = await asFirm(() => automationRules.runRule('expiry_watch', { now: NOW }));

    expect(summary.examined).toBe(1);
    expect(summary.raised).toBe(1);
    const decision = await asFirm(() => Decision.findOne({ type: 'stock_disposal' }).lean());
    expect(decision.status).toBe('pending');
    expect(decision.evidence.batchNo).toBe('SOON');
    expect(decision.evidence.daysLeft).toBe(20);
  });

  test('the decision carries the lot value only when the rate basis is known', async () => {
    await asFirm(() => InventoryEntry.create([
      lot({ batchNo: 'PER-BOX', purchaseRate: 100, purchaseRateBasis: 'per_box', qtyBoxes: 5 }),
      lot({ batchNo: 'UNKNOWN', purchaseRate: 100, purchaseRateBasis: 'unknown' }),
    ]));
    await asFirm(() => automationRules.runRule('expiry_watch', { now: NOW }));

    const decisions = await asFirm(() => Decision.find({ type: 'stock_disposal' }).lean());
    const perBox = decisions.find((entry) => entry.evidence.batchNo === 'PER-BOX');
    const unknown = decisions.find((entry) => entry.evidence.batchNo === 'UNKNOWN');
    expect(perBox.amount).toBe(500);
    expect(unknown.amount).toBe(0);
  });

  test('running twice raises nothing the second time', async () => {
    await asFirm(() => InventoryEntry.create(lot({ batchNo: 'ONCE' })));
    const first = await asFirm(() => automationRules.runRule('expiry_watch', { now: NOW }));
    const second = await asFirm(() => automationRules.runRule('expiry_watch', { now: NOW }));

    expect(first.raised).toBe(1);
    expect(second.raised).toBe(0);
    expect(second.skippedOpen).toBe(1);
    expect(await asFirm(() => Decision.countDocuments({ type: 'stock_disposal' }))).toBe(1);
  });

  test('a settled decision does not block a new one for the same lot', async () => {
    const [entry] = await asFirm(() => InventoryEntry.create([lot({ batchNo: 'REPEAT' })]));
    await asFirm(() => automationRules.runRule('expiry_watch', { now: NOW }));
    await asFirm(() => Decision.updateMany({ type: 'stock_disposal' }, { $set: { status: 'rejected' } }));

    const again = await asFirm(() => automationRules.runRule('expiry_watch', { now: NOW }));
    expect(again.raised).toBe(1);
    expect(await asFirm(() => Decision.countDocuments({ subjectId: entry._id }))).toBe(2);
  });

  test('a lot with no stock left is not worth a decision', async () => {
    await asFirm(() => InventoryEntry.create(lot({ qtyBoxes: 0 })));
    const summary = await asFirm(() => automationRules.runRule('expiry_watch', { now: NOW }));
    expect(summary.raised).toBe(0);
  });

  test('rejected stock is outside the default window', async () => {
    await asFirm(() => InventoryEntry.create(lot({ qcStatus: 'rejected', batchNo: 'REJECTED' })));
    const summary = await asFirm(() => automationRules.runRule('expiry_watch', { now: NOW }));
    expect(summary.raised).toBe(0);
  });

  test('the configured warning window is what decides', async () => {
    await asFirm(() => InventoryEntry.create(lot({ expiryDate: inDays(60), batchNo: 'SIXTY' })));
    await asFirm(() => automationRules.updateRule('expiry_watch', { config: { warningDays: 30 } }));
    const narrow = await asFirm(() => automationRules.runRule('expiry_watch', { now: NOW }));
    expect(narrow.raised).toBe(0);

    await asFirm(() => automationRules.updateRule('expiry_watch', { config: { warningDays: 90 } }));
    const wide = await asFirm(() => automationRules.runRule('expiry_watch', { now: NOW }));
    expect(wide.raised).toBe(1);
  });

  test('the decision follows the active disposal policy when there is one', async () => {
    await asFirm(() => DecisionPolicy.create({
      name: 'Disposal', subjectType: 'stock_disposal', isActive: true,
      bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['owner'], mode: 'any' }],
    }));
    await asFirm(() => InventoryEntry.create(lot({ batchNo: 'POLICY' })));
    await asFirm(() => automationRules.runRule('expiry_watch', { now: NOW }));

    const decision = await asFirm(() => Decision.findOne({ type: 'stock_disposal' }).lean());
    expect(decision.steps[0].role).toBe('owner');
  });

  test('the run is recorded so the console can show when it last worked', async () => {
    await asFirm(() => InventoryEntry.create(lot()));
    await asFirm(() => automationRules.runRule('expiry_watch', { now: NOW }));
    const rule = await asFirm(() => AutomationRule.findOne({ type: 'expiry_watch' }).lean());
    expect(rule.lastRunAt).toEqual(NOW);
    expect(rule.lastRunSummary.raised).toBe(1);
  });
});

describe('the rule routes', () => {
  test('a rule appears on first read, disabled, with its defaults', async () => {
    const response = await asFirm(() => request(app).get('/api/automation/rules'));
    expect(response.status).toBe(200);
    const rule = response.body.find((entry) => entry.type === 'expiry_watch');
    expect(rule).toMatchObject({ enabled: false, label: 'Lots nearing expiry' });
    expect(rule.config.warningDays).toBe(90);
    expect(rule.configFields).toEqual([{ key: 'warningDays', label: 'Warning window in days', kind: 'integer' }]);
  });

  test('a rule can be turned on and reconfigured', async () => {
    const response = await asFirm(() => request(app).patch('/api/automation/rules/expiry_watch')
      .send({ enabled: true, config: { warningDays: 45 } }));
    expect(response.status).toBe(200);
    expect(response.body.enabled).toBe(true);
    expect(response.body.config.warningDays).toBe(45);
    expect(response.body.config.minQty).toBe(expiryWatch.DEFAULTS.minQty);
  });

  test('a window outside a sane range is refused', async () => {
    const response = await asFirm(() => request(app).patch('/api/automation/rules/expiry_watch')
      .send({ config: { warningDays: 4000 } }));
    expect(response.status).toBe(400);
  });

  test('an unknown rule is a 404 rather than a silent no-op', async () => {
    const response = await asFirm(() => request(app).post('/api/automation/rules/payment_run/run'));
    expect(response.status).toBe(404);
    expect(response.body.code).toBe('AUTOMATION_RULE_UNKNOWN');
  });

  test('a manual run answers with what it did', async () => {
    await asFirm(() => InventoryEntry.create(lot({ batchNo: 'MANUAL' })));
    const response = await asFirm(() => request(app).post('/api/automation/rules/expiry_watch/run'));
    expect(response.status).toBe(200);
    expect(response.body.type).toBe('expiry_watch');
    expect(response.body.raised).toBeGreaterThanOrEqual(0);
  });
});
