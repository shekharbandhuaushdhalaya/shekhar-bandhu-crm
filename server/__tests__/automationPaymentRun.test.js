const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const AutomationRule = require('../models/AutomationRule');
const Decision = require('../models/Decision');
const DecisionPolicy = require('../models/DecisionPolicy');
const Invoice = require('../models/Invoice');
const automationRules = require('../services/automationRules');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);
const NOW = new Date('2026-06-01T00:00:00.000Z');
const inDays = (days) => new Date(NOW.getTime() + days * 24 * 3600 * 1000);

const vendorA = new mongoose.Types.ObjectId();
const vendorB = new mongoose.Types.ObjectId();

let counter = 0;
function bill(overrides = {}) {
  counter += 1;
  return {
    type: 'purchase',
    isFinalized: true,
    status: 'unpaid',
    invoiceNo: `PB-${counter}`,
    supplierName: 'Herb Traders',
    vendorId: vendorA,
    date: inDays(-40),
    dueDate: inDays(3),
    amount: 12000,
    amountPaid: 0,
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
    AutomationRule.deleteMany({}), Decision.deleteMany({}),
    DecisionPolicy.deleteMany({}), Invoice.deleteMany({}),
  ]);
});

describe('the payment run batches by vendor', () => {
  test('two bills from one vendor raise one decision for the total', async () => {
    await asFirm(() => Invoice.create([
      bill({ amount: 12000 }),
      bill({ amount: 8000 }),
    ]));
    const summary = await asFirm(() => automationRules.runRule('payment_run', { now: NOW }));

    expect(summary.examined).toBe(1);
    expect(summary.raised).toBe(1);
    const decision = await asFirm(() => Decision.findOne({ type: 'payment_run' }).lean());
    expect(decision.amount).toBe(20000);
    expect(decision.evidence.invoiceCount).toBe(2);
    expect(decision.subjectModel).toBe('Vendor');
  });

  test('two vendors raise two decisions', async () => {
    await asFirm(() => Invoice.create([
      bill({ vendorId: vendorA }),
      bill({ vendorId: vendorB, supplierName: 'Packaging Co' }),
    ]));
    const summary = await asFirm(() => automationRules.runRule('payment_run', { now: NOW }));
    expect(summary.raised).toBe(2);
    const decisions = await asFirm(() => Decision.find({ type: 'payment_run' }).lean());
    expect(decisions.map((entry) => entry.evidence.vendorName).sort()).toEqual(['Herb Traders', 'Packaging Co']);
  });

  test('a bill beyond the horizon is not in the run', async () => {
    await asFirm(() => Invoice.create(bill({ dueDate: inDays(30) })));
    const summary = await asFirm(() => automationRules.runRule('payment_run', { now: NOW }));
    expect(summary.raised).toBe(0);
  });

  test('an overdue bill is in the run and its overdue part is reported', async () => {
    await asFirm(() => Invoice.create([
      bill({ dueDate: inDays(-10), amount: 5000 }),
      bill({ dueDate: inDays(2), amount: 7000 }),
    ]));
    await asFirm(() => automationRules.runRule('payment_run', { now: NOW }));
    const decision = await asFirm(() => Decision.findOne({ type: 'payment_run' }).lean());
    expect(decision.evidence.overdueTotal).toBe(5000);
    expect(decision.evidence.invoices[0].daysUntilDue).toBe(-10);
  });

  test('only the unpaid balance counts', async () => {
    await asFirm(() => Invoice.create(bill({ amount: 10000, amountPaid: 4000 })));
    await asFirm(() => automationRules.runRule('payment_run', { now: NOW }));
    const decision = await asFirm(() => Decision.findOne({ type: 'payment_run' }).lean());
    expect(decision.amount).toBe(6000);
  });

  test('a paid bill is not in the run', async () => {
    await asFirm(() => Invoice.create(bill({ status: 'paid' })));
    const summary = await asFirm(() => automationRules.runRule('payment_run', { now: NOW }));
    expect(summary.examined).toBe(0);
  });

  test('a sale invoice is not a payment to make', async () => {
    await asFirm(() => Invoice.create(bill({ type: 'sale' })));
    const summary = await asFirm(() => automationRules.runRule('payment_run', { now: NOW }));
    expect(summary.examined).toBe(0);
  });

  test('a run below the configured floor is skipped', async () => {
    await asFirm(() => Invoice.create(bill({ amount: 500 })));
    await asFirm(() => automationRules.updateRule('payment_run', { config: { minAmount: 1000 } }));
    const summary = await asFirm(() => automationRules.runRule('payment_run', { now: NOW }));
    expect(summary.raised).toBe(0);
    expect(summary.skippedSmall).toBe(1);
  });

  test('a second run does not raise the same vendor twice', async () => {
    await asFirm(() => Invoice.create(bill()));
    const first = await asFirm(() => automationRules.runRule('payment_run', { now: NOW }));
    const second = await asFirm(() => automationRules.runRule('payment_run', { now: NOW }));
    expect(first.raised).toBe(1);
    expect(second.raised).toBe(0);
    expect(second.skippedOpen).toBe(1);
  });

  test('an approved run is asked about again while its bills are still unpaid', async () => {
    await asFirm(() => Invoice.create(bill({ amount: 1000 })));
    await asFirm(() => automationRules.runRule('payment_run', { now: NOW }));
    await asFirm(() => Decision.updateMany({ type: 'payment_run' }, { $set: { status: 'approved' } }));
    await asFirm(() => Invoice.create(bill({ amount: 2000 })));

    const again = await asFirm(() => automationRules.runRule('payment_run', { now: NOW }));
    expect(again.raised).toBe(1);
    // Approval records the instruction; the bills stay unpaid until the money moves, so the
    // next run asks for both of them again.
    const latest = await asFirm(() => Decision.findOne({ type: 'payment_run', status: 'pending' }).lean());
    expect(latest.amount).toBe(3000);
    expect(latest.evidence.invoiceCount).toBe(2);
  });

  test('the run carries the policy band for its total, so a big run needs a bigger approver', async () => {
    await asFirm(() => DecisionPolicy.create({
      name: 'Payments', subjectType: 'payment_run', isActive: true,
      bands: [
        { minAmount: 0, maxAmount: 25000, approverRoles: ['accountant'], mode: 'any' },
        { minAmount: 25000, maxAmount: null, approverRoles: ['owner'], mode: 'any' },
      ],
    }));
    await asFirm(() => Invoice.create(bill({ amount: 60000 })));
    await asFirm(() => automationRules.runRule('payment_run', { now: NOW }));
    const decision = await asFirm(() => Decision.findOne({ type: 'payment_run' }).lean());
    expect(decision.steps[0].role).toBe('owner');
  });

  test('a long list of bills is capped on the decision and flagged as truncated', async () => {
    const many = Array.from({ length: 25 }, () => bill({ amount: 100 }));
    await asFirm(() => Invoice.create(many));
    await asFirm(() => automationRules.runRule('payment_run', { now: NOW }));
    const decision = await asFirm(() => Decision.findOne({ type: 'payment_run' }).lean());
    expect(decision.evidence.invoices).toHaveLength(20);
    expect(decision.evidence.truncated).toBe(true);
    expect(decision.amount).toBe(2500);
  });
});
