const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../middleware/authorize', () => ({ authorize: () => (req, _res, next) => next() }));

const Decision = require('../models/Decision');
const DecisionLog = require('../models/DecisionLog');
const DecisionPolicy = require('../models/DecisionPolicy');
const decisionService = require('../services/decisionService');
const decisionsRouter = require('../routes/system/decisions');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);

const app = express();
app.use(express.json());
app.use((req, _res, next) => runWithTenant({ firmId }, () => {
  req.user = { id: new mongoose.Types.ObjectId().toString(), role: 'admin', name: 'Owner' };
  next();
}));
app.use('/api/decisions', decisionsRouter);

const request_ = () => ({
  type: 'purchase_order',
  subjectModel: 'PurchaseOrder',
  subjectId: new mongoose.Types.ObjectId(),
  subjectLabel: 'PO-1',
  amount: 4000,
});

async function policy(overrides = {}) {
  return DecisionPolicy.create({
    name: 'Purchases',
    subjectType: 'purchase_order',
    isActive: true,
    bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['admin'], mode: 'any' }],
    escalation: { afterHours: 24, role: 'admin', maxEscalations: 2 },
    ...overrides,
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
  await Promise.all([Decision.deleteMany({}), DecisionLog.deleteMany({}), DecisionPolicy.deleteMany({})]);
});

describe('withdrawing a request', () => {
  test('a pending request can be withdrawn, with a reason in the log', async () => {
    const p = await asFirm(() => policy());
    const decision = await asFirm(() => decisionService.createRequest({ ...request_(), policy: p }));

    const cancelled = await asFirm(() => decisionService.cancel({
      decisionId: decision._id,
      actor: { id: new mongoose.Types.ObjectId(), role: 'admin' },
      reason: 'ordered from another supplier',
    }));

    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.decidedAt).toBeTruthy();
    const log = await asFirm(() => DecisionLog.findOne({ decisionId: decision._id, action: 'cancelled' }).lean());
    expect(log.note).toBe('ordered from another supplier');
  });

  test('a decided request cannot be withdrawn: its signature stands', async () => {
    const p = await asFirm(() => policy({ fourEyes: false }));
    const decision = await asFirm(() => decisionService.createRequest({ ...request_(), policy: p }));
    await asFirm(() => decisionService.decide({
      decisionId: decision._id, actor: { id: new mongoose.Types.ObjectId(), role: 'admin' }, outcome: 'approve',
    }));

    await expect(asFirm(() => decisionService.cancel({
      decisionId: decision._id, actor: { role: 'admin' }, reason: 'changed my mind',
    }))).rejects.toMatchObject({ code: 'DECISION_NOT_PENDING' });
  });

  test('an auto-approved request cannot be withdrawn either', async () => {
    const p = await asFirm(() => policy({ autoApprove: { enabled: true, maxAmount: 5000 } }));
    const decision = await asFirm(() => decisionService.createRequest({ ...request_(), policy: p }));
    await expect(asFirm(() => decisionService.cancel({
      decisionId: decision._id, actor: { role: 'admin' }, reason: 'too late',
    }))).rejects.toMatchObject({ code: 'DECISION_NOT_PENDING' });
  });

  test('the route withdraws one and insists on a reason', async () => {
    const p = await asFirm(() => policy());
    const decision = await asFirm(() => decisionService.createRequest({ ...request_(), policy: p }));

    const bare = await asFirm(() => request(app).post(`/api/decisions/${decision._id}/cancel`).send({}));
    expect(bare.status).toBe(400);

    const ok = await asFirm(() => request(app)
      .post(`/api/decisions/${decision._id}/cancel`)
      .send({ reason: 'requisition filled elsewhere' }));
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('cancelled');
  });
});

describe('escalation has an end', () => {
  test('it escalates up to the ceiling and then stops', async () => {
    const p = await asFirm(() => policy({ escalation: { afterHours: 24, role: 'admin', maxEscalations: 2 } }));
    const decision = await asFirm(() => decisionService.createRequest({ ...request_(), policy: p }));

    let at = new Date(Date.now() + 25 * 3600 * 1000);
    expect((await asFirm(() => decisionService.escalateOverdue({ now: at }))).length).toBe(1);
    at = new Date(at.getTime() + 25 * 3600 * 1000);
    expect((await asFirm(() => decisionService.escalateOverdue({ now: at }))).length).toBe(1);
    at = new Date(at.getTime() + 25 * 3600 * 1000);
    expect((await asFirm(() => decisionService.escalateOverdue({ now: at }))).length).toBe(0);

    const reloaded = await asFirm(() => Decision.findById(decision._id).lean());
    expect(reloaded.escalationCount).toBe(2);
    expect(reloaded.status).toBe('pending');
  });

  test('a request nobody answers is expired, not left pending forever', async () => {
    const p = await asFirm(() => policy({ escalation: { afterHours: 24, role: 'admin', maxEscalations: 1 } }));
    const decision = await asFirm(() => decisionService.createRequest({ ...request_(), policy: p }));

    let at = new Date(Date.now() + 25 * 3600 * 1000);
    await asFirm(() => decisionService.escalateOverdue({ now: at }));
    at = new Date(at.getTime() + 25 * 3600 * 1000);

    const expired = await asFirm(() => decisionService.expireExhausted({ now: at }));
    expect(expired.map(String)).toEqual([String(decision._id)]);

    const reloaded = await asFirm(() => Decision.findById(decision._id).lean());
    expect(reloaded.status).toBe('expired');
    const log = await asFirm(() => DecisionLog.findOne({ decisionId: decision._id, action: 'expired' }).lean());
    expect(log.note).toMatch(/nobody answered after 1 escalation/);

    // A second sweep finds nothing: expiry is not a loop.
    expect(await asFirm(() => decisionService.expireExhausted({ now: at }))).toEqual([]);
  });

  test('a request still inside its escalation budget is left alone', async () => {
    const p = await asFirm(() => policy({ escalation: { afterHours: 24, role: 'admin', maxEscalations: 3 } }));
    const decision = await asFirm(() => decisionService.createRequest({ ...request_(), policy: p }));
    const at = new Date(Date.now() + 25 * 3600 * 1000);
    await asFirm(() => decisionService.escalateOverdue({ now: at }));
    expect(await asFirm(() => decisionService.expireExhausted({ now: at }))).toEqual([]);
    expect((await asFirm(() => Decision.findById(decision._id).lean())).status).toBe('pending');
  });

  test('a policy with no escalation role never expires anything', async () => {
    const p = await asFirm(() => policy({ escalation: { afterHours: 24, role: '', maxEscalations: 1 } }));
    const decision = await asFirm(() => decisionService.createRequest({ ...request_(), policy: p }));
    await asFirm(() => Decision.updateOne({ _id: decision._id }, { $set: { escalationCount: 5, dueAt: new Date(Date.now() - 1000) } }));
    expect(await asFirm(() => decisionService.expireExhausted())).toEqual([]);
  });

  test('an expired request drops out of the pending inbox', async () => {
    const p = await asFirm(() => policy({ escalation: { afterHours: 24, role: 'admin', maxEscalations: 1 } }));
    const decision = await asFirm(() => decisionService.createRequest({ ...request_(), policy: p }));
    await asFirm(() => Decision.updateOne({ _id: decision._id }, { $set: { escalationCount: 1, dueAt: new Date(Date.now() - 1000) } }));
    await asFirm(() => decisionService.expireExhausted());

    const inbox = await asFirm(() => decisionService.listForUser({ user: { id: new mongoose.Types.ObjectId(), role: 'admin' } }));
    expect(inbox).toEqual([]);
    const history = await asFirm(() => decisionService.listForUser({ user: { role: 'admin' }, status: 'expired' }));
    expect(history.map((row) => String(row._id))).toEqual([String(decision._id)]);
  });
});

describe('the inbox reaches every request, not just the first page', () => {
  async function seed(count) {
    const p = await asFirm(() => policy());
    for (let index = 0; index < count; index += 1) {
      await asFirm(() => decisionService.createRequest({ ...request_(), subjectLabel: `PO-${index + 1}`, policy: p }));
    }
  }

  test('page two holds the requests page one stopped short of, and the total is reported', async () => {
    await seed(3);

    const first = await asFirm(() => request(app).get('/api/decisions?status=pending&page=1&limit=2'));
    expect(first.status).toBe(200);
    expect(first.headers['x-total-count']).toBe('3');
    expect(first.body).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2 });
    expect(first.body.items).toHaveLength(2);

    const second = await asFirm(() => request(app).get('/api/decisions?status=pending&page=2&limit=2'));
    expect(second.status).toBe(200);
    expect(second.body.items).toHaveLength(1);

    const seen = new Set([...first.body.items, ...second.body.items].map((row) => String(row._id)));
    expect(seen.size).toBe(3);
  });

  test('a client that asks for no page still gets a bare array, as it always did', async () => {
    await seed(2);
    const bare = await asFirm(() => request(app).get('/api/decisions?status=pending'));
    expect(bare.status).toBe(200);
    expect(Array.isArray(bare.body)).toBe(true);
    expect(bare.body).toHaveLength(2);
    expect(bare.headers['x-total-count']).toBe('2');
  });

  test('a malformed page is refused instead of silently replaced', async () => {
    const bad = await asFirm(() => request(app).get('/api/decisions?status=pending&page=0'));
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('INVALID_PAGINATION');
  });
});
