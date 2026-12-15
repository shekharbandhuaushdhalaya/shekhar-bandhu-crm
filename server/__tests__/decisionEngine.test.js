const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Decision = require('../models/Decision');
const DecisionPolicy = require('../models/DecisionPolicy');
const DecisionLog = require('../models/DecisionLog');
const decisionService = require('../services/decisionService');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

function policy(overrides = {}) {
  return new DecisionPolicy({
    name: 'Purchase order approval',
    subjectType: 'purchase_order',
    bands: [
      { minAmount: 0, maxAmount: 50000, approverRoles: ['manager'], mode: 'any' },
      { minAmount: 50000, maxAmount: null, approverRoles: ['manager', 'admin'], mode: 'all' },
    ],
    escalation: { afterHours: 24, role: 'admin' },
    ...overrides,
  });
}

function request(overrides = {}) {
  return {
    type: 'purchase_order',
    subjectModel: 'PurchaseOrder',
    subjectId: new mongoose.Types.ObjectId(),
    subjectLabel: 'PO-2026-0001',
    amount: 10000,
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
  await Promise.all([Decision.deleteMany({}), DecisionPolicy.deleteMany({}), DecisionLog.deleteMany({})]);
});

describe('band selection', () => {
  test('picks the band that contains the amount', () => {
    expect(decisionService.pickBand(policy(), 1000).approverRoles).toEqual(['manager']);
    expect(decisionService.pickBand(policy(), 75000).approverRoles).toEqual(['manager', 'admin']);
  });

  test('a value above the last band still gets the last band', () => {
    expect(decisionService.pickBand(policy(), 10_000_000).approverRoles).toEqual(['manager', 'admin']);
  });

  test('a policy with no bands falls back to admin rather than silently approving', () => {
    expect(decisionService.pickBand({ bands: [] }, 100).approverRoles).toEqual(['admin']);
  });

  test('auto-approve respects its ceiling', () => {
    const withAuto = { autoApprove: { enabled: true, maxAmount: 5000 } };
    expect(decisionService.shouldAutoApprove(withAuto, 4000)).toBe(true);
    expect(decisionService.shouldAutoApprove(withAuto, 6000)).toBe(false);
    expect(decisionService.shouldAutoApprove({ autoApprove: { enabled: false } }, 1)).toBe(false);
  });
});

describe('creating a request', () => {
  test('under the auto-approve ceiling the decision is made, not queued', async () => {
    const p = await asFirm(() => policy({ autoApprove: { enabled: true, maxAmount: 20000 } }).save());
    const decision = await asFirm(() => decisionService.createRequest({ ...request(), policy: p }));
    expect(decision.status).toBe('auto_approved');
    expect(decision.steps).toHaveLength(0);
    expect(decision.signature.meaning).toMatch(/auto-approved/);
  });

  test('above the ceiling it queues the band approvers with a due date', async () => {
    const p = await asFirm(() => policy().save());
    const decision = await asFirm(() => decisionService.createRequest({ ...request({ amount: 75000 }), policy: p }));
    expect(decision.status).toBe('pending');
    expect(decision.steps.map((step) => step.role)).toEqual(['manager', 'admin']);
    expect(decision.dueAt).toBeInstanceOf(Date);
  });

  test('the request is logged at creation', async () => {
    const p = await asFirm(() => policy().save());
    const decision = await asFirm(() => decisionService.createRequest({ ...request(), policy: p }));
    const history = await asFirm(() => DecisionLog.find({ decisionId: decision._id }).lean());
    expect(history.map((entry) => entry.action)).toEqual(['created']);
  });
});

describe('deciding', () => {
  const manager = () => ({ id: new mongoose.Types.ObjectId().toString(), role: 'manager' });
  const admin = () => ({ id: new mongoose.Types.ObjectId().toString(), role: 'admin' });

  test('the person who raised it cannot approve it', async () => {
    const requester = manager();
    const p = await asFirm(() => policy().save());
    const decision = await asFirm(() => decisionService.createRequest({ ...request(), policy: p, requestedBy: requester.id }));
    await expect(asFirm(() => decisionService.decide({ decisionId: decision._id, actor: requester, outcome: 'approve' })))
      .rejects.toThrow(/cannot approve/);
  });

  test('a role outside the step cannot approve it', async () => {
    const p = await asFirm(() => policy().save());
    const decision = await asFirm(() => decisionService.createRequest({ ...request(), policy: p }));
    await expect(asFirm(() => decisionService.decide({ decisionId: decision._id, actor: { id: new mongoose.Types.ObjectId().toString(), role: 'agent' }, outcome: 'approve' })))
      .rejects.toThrow(/waiting on manager/);
  });

  test('any-of band approves on the first approval', async () => {
    const p = await asFirm(() => policy().save());
    const decision = await asFirm(() => decisionService.createRequest({ ...request({ amount: 1000 }), policy: p }));
    const decided = await asFirm(() => decisionService.decide({ decisionId: decision._id, actor: manager(), outcome: 'approve' }));
    expect(decided.status).toBe('approved');
    expect(decided.signature.meaning).toMatch(/approved as manager/);
  });

  test('all-of band waits for the second approver', async () => {
    const p = await asFirm(() => policy().save());
    const decision = await asFirm(() => decisionService.createRequest({ ...request({ amount: 90000 }), policy: p }));
    const first = await asFirm(() => decisionService.decide({ decisionId: decision._id, actor: manager(), outcome: 'approve' }));
    expect(first.status).toBe('pending');
    expect(first.currentStep).toBe(1);
    const second = await asFirm(() => decisionService.decide({ decisionId: decision._id, actor: admin(), outcome: 'approve' }));
    expect(second.status).toBe('approved');
  });

  test('a rejection closes the request and cannot be decided again', async () => {
    const p = await asFirm(() => policy().save());
    const decision = await asFirm(() => decisionService.createRequest({ ...request(), policy: p }));
    const rejected = await asFirm(() => decisionService.decide({ decisionId: decision._id, actor: manager(), outcome: 'reject', comment: 'no budget' }));
    expect(rejected.status).toBe('rejected');
    await expect(asFirm(() => decisionService.decide({ decisionId: decision._id, actor: manager(), outcome: 'approve' })))
      .rejects.toThrow(/already rejected/);
  });

  test('every decision leaves a log entry', async () => {
    const p = await asFirm(() => policy().save());
    const decision = await asFirm(() => decisionService.createRequest({ ...request(), policy: p }));
    await asFirm(() => decisionService.decide({ decisionId: decision._id, actor: manager(), outcome: 'approve', comment: 'ok' }));
    const history = await asFirm(() => DecisionLog.find({ decisionId: decision._id }).sort({ at: 1 }).lean());
    expect(history.map((entry) => entry.action)).toEqual(['created', 'step_approved']);
    expect(history[1].note).toBe('ok');
  });
});

describe('escalation', () => {
  test('an overdue decision moves to the escalation role, once', async () => {
    const p = await asFirm(() => policy().save());
    const decision = await asFirm(() => decisionService.createRequest({ ...request(), policy: p }));
    const later = new Date(Date.now() + 25 * 3600 * 1000);
    const escalated = await asFirm(() => decisionService.escalateOverdue({ now: later }));
    expect(escalated.map(String)).toEqual([String(decision._id)]);

    const reloaded = await asFirm(() => Decision.findById(decision._id));
    expect(reloaded.escalationCount).toBe(1);
    expect(reloaded.steps.at(-1).role).toBe('admin');

    const again = await asFirm(() => decisionService.escalateOverdue({ now: later }));
    expect(again).toEqual([]);
  });

  test('a policy with no escalation role leaves the decision where it is', async () => {
    const p = await asFirm(() => policy({ escalation: { afterHours: 24, role: '' } }).save());
    await asFirm(() => decisionService.createRequest({ ...request(), policy: p }));
    const escalated = await asFirm(() => decisionService.escalateOverdue({ now: new Date(Date.now() + 48 * 3600 * 1000) }));
    expect(escalated).toEqual([]);
  });
});

describe('decision log is append-only', () => {
  test('updating a log row is refused', async () => {
    const p = await asFirm(() => policy().save());
    const decision = await asFirm(() => decisionService.createRequest({ ...request(), policy: p }));
    await expect(asFirm(() => DecisionLog.updateOne({ decisionId: decision._id }, { $set: { note: 'rewritten' } })))
      .rejects.toThrow(/append-only/);
  });
});
