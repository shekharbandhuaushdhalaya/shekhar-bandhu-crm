const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const Decision = require('../models/Decision');
const { buildApprovalQueue } = require('../services/approvalQueueService');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);
const managerId = new mongoose.Types.ObjectId();
const ownerId = new mongoose.Types.ObjectId();

const decision = (overrides = {}) => ({
  type: 'purchase_order',
  subjectModel: 'PurchaseOrder',
  subjectId: new mongoose.Types.ObjectId(),
  subjectLabel: 'PO-2026-0042',
  amount: 75000,
  status: 'pending',
  steps: [{ order: 1, role: 'manager', status: 'pending' }],
  currentStep: 0,
  ...overrides,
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
  await Decision.deleteMany({});
});

const canSee = () => true;

test('the manager sees the decision waiting on their role', async () => {
  await asFirm(() => Decision.create(decision()));
  const queue = await asFirm(() => buildApprovalQueue({ canSee, userId: String(managerId), role: 'manager', type: 'decision' }));
  expect(queue.items).toHaveLength(1);
  const item = queue.items[0];
  expect(item.sourceType).toBe('decision');
  expect(item.reference).toBe('PO-2026-0042');
  expect(item.canDecide).toBe(true);
  expect(item.actions.map((action) => action.fixedBody.outcome)).toEqual(['approve', 'reject', 'return']);
  expect(item.actions[0].path).toBe(`/decisions/${item.id}/decide`);
});

test('a role that is not on the current step does not see it', async () => {
  await asFirm(() => Decision.create(decision()));
  const queue = await asFirm(() => buildApprovalQueue({ canSee, userId: String(ownerId), role: 'agent', type: 'decision' }));
  expect(queue.items).toEqual([]);
  expect(queue.sources[0].total).toBe(0);
});

test('an admin sees every pending decision', async () => {
  await asFirm(() => Decision.create(decision()));
  const queue = await asFirm(() => buildApprovalQueue({ canSee, userId: String(ownerId), role: 'admin', type: 'decision' }));
  expect(queue.items).toHaveLength(1);
});

test('the requester sees their own request but cannot decide it', async () => {
  await asFirm(() => Decision.create(decision({ requestedBy: managerId })));
  const queue = await asFirm(() => buildApprovalQueue({ canSee, userId: String(managerId), role: 'manager', type: 'decision' }));
  expect(queue.items).toHaveLength(1);
  expect(queue.items[0].canDecide).toBe(false);
  expect(queue.items[0].blockedReason).toBe('MAKER_CHECKER_SELF');
  expect(queue.items[0].actions).toEqual([]);
});

test('a named approver sees it even when their role differs', async () => {
  await asFirm(() => Decision.create(decision({ steps: [{ order: 1, role: 'owner', userId: managerId, status: 'pending' }] })));
  const queue = await asFirm(() => buildApprovalQueue({ canSee, userId: String(managerId), role: 'manager', type: 'decision' }));
  expect(queue.items).toHaveLength(1);
  expect(queue.items[0].canDecide).toBe(true);
});

test('closed decisions never appear', async () => {
  await asFirm(() => Decision.create(decision({ status: 'approved' })));
  const queue = await asFirm(() => buildApprovalQueue({ canSee, userId: String(managerId), role: 'manager', type: 'decision' }));
  expect(queue.items).toEqual([]);
});
