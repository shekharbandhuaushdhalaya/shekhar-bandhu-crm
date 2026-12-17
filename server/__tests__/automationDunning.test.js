const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const AutomationRule = require('../models/AutomationRule');
const Decision = require('../models/Decision');
const DecisionPolicy = require('../models/DecisionPolicy');
const Invoice = require('../models/Invoice');
const automationRules = require('../services/automationRules');
const dunning = require('../services/rules/dunning');
const { runWithTenant } = require('../utils/tenantContext');

jest.setTimeout(60000);

let mongoServer;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);
const NOW = new Date('2026-06-01T00:00:00.000Z');
const daysAgo = (days) => new Date(NOW.getTime() - days * 24 * 3600 * 1000);

let invoiceCounter = 0;
function invoice(overrides = {}) {
  invoiceCounter += 1;
  return {
    type: 'sale',
    isFinalized: true,
    status: 'unpaid',
    invoiceNo: `INV-${invoiceCounter}`,
    customerName: 'Vaidya Stores',
    date: daysAgo(60),
    dueDate: daysAgo(30),
    amount: 25000,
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
    AutomationRule.deleteMany({}),
    Decision.deleteMany({}),
    DecisionPolicy.deleteMany({}),
    Invoice.deleteMany({}),
  ]);
});

describe('the dunning rule asks about invoices past the grace period', () => {
  test('an overdue invoice raises a collection decision with its ageing band', async () => {
    await asFirm(() => Invoice.create(invoice({ dueDate: daysAgo(45), amount: 25000 })));
    const summary = await asFirm(() => automationRules.runRule('dunning', { now: NOW }));

    expect(summary.raised).toBe(1);
    const decision = await asFirm(() => Decision.findOne({ type: 'dunning' }).lean());
    expect(decision.amount).toBe(25000);
    expect(decision.evidence.band).toBe('b31_60');
    expect(decision.evidence.daysOverdue).toBe(45);
    expect(decision.evidence.suggestedAction).toContain('written reminder');
  });

  test('an invoice inside the grace period is left alone', async () => {
    await asFirm(() => Invoice.create(invoice({ dueDate: daysAgo(5) })));
    const summary = await asFirm(() => automationRules.runRule('dunning', { now: NOW }));
    expect(summary.raised).toBe(0);
  });

  test('only the unpaid balance is asked about', async () => {
    await asFirm(() => Invoice.create(invoice({ amount: 25000, amountPaid: 20000 })));
    await asFirm(() => automationRules.runRule('dunning', { now: NOW }));
    const decision = await asFirm(() => Decision.findOne({ type: 'dunning' }).lean());
    expect(decision.amount).toBe(5000);
  });

  test('a settled invoice is not asked about', async () => {
    await asFirm(() => Invoice.create(invoice({ status: 'paid' })));
    const summary = await asFirm(() => automationRules.runRule('dunning', { now: NOW }));
    expect(summary.raised).toBe(0);
    expect(summary.examined).toBe(0);
  });

  test('a balance below the configured floor is not worth a decision', async () => {
    await asFirm(() => Invoice.create(invoice({ amount: 400 })));
    await asFirm(() => automationRules.updateRule('dunning', { config: { minAmount: 1000 } }));
    const summary = await asFirm(() => automationRules.runRule('dunning', { now: NOW }));
    expect(summary.raised).toBe(0);
    expect(summary.skippedSmall).toBe(1);
  });

  test('running twice on the same band raises nothing the second time', async () => {
    await asFirm(() => Invoice.create(invoice({ dueDate: daysAgo(45) })));
    const first = await asFirm(() => automationRules.runRule('dunning', { now: NOW }));
    const second = await asFirm(() => automationRules.runRule('dunning', { now: NOW }));
    expect(first.raised).toBe(1);
    expect(second.raised).toBe(0);
    expect(second.skippedOpen).toBe(1);
  });

  test('an invoice that moves into a worse band is asked about again', async () => {
    await asFirm(() => Invoice.create(invoice({ dueDate: daysAgo(20) })));
    await asFirm(() => automationRules.runRule('dunning', { now: NOW }));

    const later = new Date(NOW.getTime() + 45 * 24 * 3600 * 1000);
    const summary = await asFirm(() => automationRules.runRule('dunning', { now: later }));
    expect(summary.raised).toBe(1);
    const bands = await asFirm(() => Decision.find({ type: 'dunning' }).lean());
    expect(bands.map((entry) => entry.evidence.band).sort()).toEqual(['b0_30', 'b61_90']);
  });

  test('the bands match the ageing report', () => {
    expect(dunning.bandOf(0)).toBe('b0_30');
    expect(dunning.bandOf(30)).toBe('b0_30');
    expect(dunning.bandOf(31)).toBe('b31_60');
    expect(dunning.bandOf(61)).toBe('b61_90');
    expect(dunning.bandOf(91)).toBe('b90_plus');
  });

  test('the collection policy supplies the approver when one is configured', async () => {
    await asFirm(() => DecisionPolicy.create({
      name: 'Collections', subjectType: 'dunning', isActive: true,
      bands: [{ minAmount: 0, maxAmount: null, approverRoles: ['accountant'], mode: 'any' }],
    }));
    await asFirm(() => Invoice.create(invoice()));
    await asFirm(() => automationRules.runRule('dunning', { now: NOW }));
    const decision = await asFirm(() => Decision.findOne({ type: 'dunning' }).lean());
    expect(decision.steps[0].role).toBe('accountant');
  });

  test('purchase invoices are outside this rule', async () => {
    await asFirm(() => Invoice.create(invoice({ type: 'purchase' })));
    const summary = await asFirm(() => automationRules.runRule('dunning', { now: NOW }));
    expect(summary.raised).toBe(0);
  });

  test('each rule validates its own config, so a field from another rule is refused', async () => {
    await expect(asFirm(() => automationRules.updateRule('dunning', { config: { warningDays: 30 } })))
      .rejects.toBeDefined();
  });
});
