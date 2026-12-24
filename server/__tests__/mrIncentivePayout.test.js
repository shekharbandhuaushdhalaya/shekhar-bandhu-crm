process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-mr-incentive-payout-secret-123456';

const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const MedicalRepresentative = require('../models/MedicalRepresentative');
const CommissionRule = require('../models/CommissionRule');
const MrIncentivePayout = require('../models/MrIncentivePayout');
const JournalEntry = require('../models/JournalEntry');
const { runWithTenant } = require('../utils/tenantContext');
const { calculateMrIncentive } = require('../services/mrIncentiveService');
const payoutService = require('../services/mrIncentivePayoutService');
const { getMRInvoicedSalesSummary } = require('../services/medicalRepService');

jest.mock('../services/medicalRepService', () => ({
  ...jest.requireActual('../services/medicalRepService'),
  getMRInvoicedSalesSummary: jest.fn(),
}));

let replSet;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);
const YEAR = 2026;
const MONTH = 4;

const actor = (name) => ({ id: new mongoose.Types.ObjectId().toString(), name });
const draftsman = actor('Field Ops');
const approver = actor('Sales Director');

function salesFor(mrId, net) {
  getMRInvoicedSalesSummary.mockResolvedValue(new Map([[String(mrId), {
    grossInvoicedSales: net,
    creditNoteValue: 0,
    netInvoicedSales: net,
    invoiceCount: 4,
    creditNoteCount: 0,
  }]]));
}

async function approvedPolicy(overrides = {}) {
  return CommissionRule.create({
    name: 'Field incentive FY27',
    appliesTo: 'all',
    approvalStatus: 'approved',
    active: true,
    basis: 'net_sales',
    percent: 0,
    slabs: [
      { min: 0, max: 499999, percent: 1 },
      { min: 500000, max: null, percent: 2 },
    ],
    validFrom: new Date(2026, 0, 1),
    validUntil: null,
    ...overrides,
  });
}

async function makeMr(overrides = {}) {
  return MedicalRepresentative.create({
    name: 'Rohan Sharma',
    phone: '9876543210',
    code: 'MR-1',
    isActive: true,
    monthlyTarget: 800000,
    ...overrides,
  });
}

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(replSet.getUri());
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

beforeEach(async () => {
  jest.clearAllMocks();
  await Promise.all([
    MedicalRepresentative.deleteMany({}),
    CommissionRule.deleteMany({}),
    MrIncentivePayout.deleteMany({}),
    JournalEntry.deleteMany({}),
  ]);
});

describe('pricing a month', () => {
  test('an approved policy prices the slab the sales fall in', async () => {
    const mr = await asFirm(() => makeMr());
    await asFirm(() => approvedPolicy());
    salesFor(mr._id, 1000000);

    const incentive = await asFirm(() => calculateMrIncentive(mr._id, YEAR, MONTH));

    expect(incentive.commissionStatus).toBe('configured');
    expect(incentive.slabCommissionPercent).toBe(2);
    expect(incentive.incentivePayoutAmount).toBe(20000);
    expect(incentive.achievementPercent).toBe(125);
  });

  test('without an approved policy nothing is priced', async () => {
    const mr = await asFirm(() => makeMr());
    await asFirm(() => CommissionRule.create({
      name: 'Draft rule', appliesTo: 'all', approvalStatus: 'pending_approval', active: false,
      percent: 5, validFrom: new Date(2026, 0, 1),
    }));
    salesFor(mr._id, 1000000);

    const incentive = await asFirm(() => calculateMrIncentive(mr._id, YEAR, MONTH));

    expect(incentive.commissionStatus).toBe('policy_not_configured');
    expect(incentive.slabCommissionPercent).toBeNull();
    expect(incentive.incentivePayoutAmount).toBeNull();
  });

  test('a person-specific policy wins over the firm-wide one', async () => {
    const mr = await asFirm(() => makeMr());
    await asFirm(() => approvedPolicy());
    await asFirm(() => approvedPolicy({
      name: 'Rohan override', appliesTo: 'mr', personId: mr._id, slabs: [], percent: 3,
    }));
    salesFor(mr._id, 1000000);

    const incentive = await asFirm(() => calculateMrIncentive(mr._id, YEAR, MONTH));

    expect(incentive.slabCommissionPercent).toBe(3);
    expect(incentive.incentivePayoutAmount).toBe(30000);
  });
});

describe('the payout record', () => {
  test('the period draft records what was earned and skips those with no policy', async () => {
    const priced = await asFirm(() => makeMr({ name: 'Priced Rep', code: 'MR-1' }));
    const unpriced = await asFirm(() => makeMr({ name: 'Unpriced Rep', code: 'MR-2', phone: '9876543211' }));
    await asFirm(() => approvedPolicy({ appliesTo: 'mr', personId: priced._id }));

    getMRInvoicedSalesSummary.mockImplementation(async ({ mrIds }) => new Map(mrIds.map((id) => [String(id), {
      grossInvoicedSales: 600000, creditNoteValue: 0, netInvoicedSales: 600000, invoiceCount: 2, creditNoteCount: 0,
    }])));

    const result = await asFirm(() => payoutService.draftPeriod({ year: YEAR, month: MONTH, actor: draftsman }));

    expect(result.drafted).toHaveLength(1);
    expect(result.drafted[0].payoutAmount).toBe(12000);
    expect(result.drafted[0].status).toBe('draft');
    expect(result.skipped).toEqual([
      { mrId: unpriced._id, mrName: 'Unpriced Rep', reason: 'policy_not_configured' },
    ]);
  });

  test('a second draft of the same month replaces the draft, it does not add one', async () => {
    const mr = await asFirm(() => makeMr());
    await asFirm(() => approvedPolicy());
    salesFor(mr._id, 600000);

    await asFirm(() => payoutService.draftPeriod({ year: YEAR, month: MONTH, actor: draftsman }));
    salesFor(mr._id, 900000);
    await asFirm(() => payoutService.draftPeriod({ year: YEAR, month: MONTH, actor: draftsman }));

    const payouts = await asFirm(() => MrIncentivePayout.find({}).lean());
    expect(payouts).toHaveLength(1);
    expect(payouts[0].payoutAmount).toBe(18000);
  });

  test('the draftsman cannot approve their own payout', async () => {
    const mr = await asFirm(() => makeMr());
    await asFirm(() => approvedPolicy());
    salesFor(mr._id, 600000);
    const { drafted } = await asFirm(() => payoutService.draftPeriod({ year: YEAR, month: MONTH, actor: draftsman }));

    await expect(asFirm(() => payoutService.approvePayout({ payoutId: drafted[0]._id, actor: draftsman })))
      .rejects.toMatchObject({ code: 'MR_INCENTIVE_MAKER_CHECKER_REQUIRED' });
  });
});

describe('posting follows the flag', () => {
  async function draftOne(net = 600000) {
    const mr = await asFirm(() => makeMr());
    await asFirm(() => approvedPolicy());
    salesFor(mr._id, net);
    const { drafted } = await asFirm(() => payoutService.draftPeriod({ year: YEAR, month: MONTH, actor: draftsman }));
    return drafted[0];
  }

  test('approval with the flag off keeps the payout and records why nothing posted', async () => {
    const payout = await draftOne();

    const approved = await asFirm(() => payoutService.approvePayout({
      payoutId: payout._id, actor: approver, env: {},
    }));

    expect(approved.status).toBe('approved');
    expect(approved.ledgerStatus).toBe('not_posted');
    expect(approved.ledgerNote).toMatch(/LEDGER_MR_INCENTIVE_ENABLED is off/);
    expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(0);
  });

  test('approval with the flag on accrues commission expense against a payable', async () => {
    const payout = await draftOne();

    const approved = await asFirm(() => payoutService.approvePayout({
      payoutId: payout._id, actor: approver, env: { LEDGER_MR_INCENTIVE_ENABLED: 'true' },
    }));

    expect(approved.ledgerStatus).toBe('posted');
    expect(approved.accrualJournalId).toBeTruthy();

    const entry = await asFirm(() => JournalEntry.findById(approved.accrualJournalId).lean());
    expect(entry.sourceType).toBe('mr_incentive_accrual');
    expect(entry.totalMinor).toBe(1200000);
    const debit = entry.lines.find(line => line.debitMinor > 0);
    const credit = entry.lines.find(line => line.creditMinor > 0);
    expect(debit.accountCode).toBe('5220');
    expect(credit.accountCode).toBe('2050');
  });

  test('paying settles the payable from the bank, not a second expense', async () => {
    const payout = await draftOne();
    const env = { LEDGER_MR_INCENTIVE_ENABLED: 'true' };
    await asFirm(() => payoutService.approvePayout({ payoutId: payout._id, actor: approver, env }));

    const paid = await asFirm(() => payoutService.payPayout({
      payoutId: payout._id, reference: 'NEFT-7781', actor: approver, env,
    }));

    expect(paid.status).toBe('paid');
    expect(paid.paymentReference).toBe('NEFT-7781');
    const entry = await asFirm(() => JournalEntry.findById(paid.paymentJournalId).lean());
    const debit = entry.lines.find(line => line.debitMinor > 0);
    const credit = entry.lines.find(line => line.creditMinor > 0);
    expect(debit.accountCode).toBe('2050');
    expect(credit.accountCode).toBe('1020');
  });

  test('a payout cannot be paid before it is approved, or paid twice', async () => {
    const payout = await draftOne();
    const env = { LEDGER_MR_INCENTIVE_ENABLED: 'true' };

    await expect(asFirm(() => payoutService.payPayout({ payoutId: payout._id, reference: 'NEFT-1', actor: approver, env })))
      .rejects.toMatchObject({ code: 'MR_INCENTIVE_PAYOUT_NOT_APPROVED' });

    await asFirm(() => payoutService.approvePayout({ payoutId: payout._id, actor: approver, env }));
    await asFirm(() => payoutService.payPayout({ payoutId: payout._id, reference: 'NEFT-1', actor: approver, env }));

    await expect(asFirm(() => payoutService.payPayout({ payoutId: payout._id, reference: 'NEFT-2', actor: approver, env })))
      .rejects.toMatchObject({ code: 'MR_INCENTIVE_PAYOUT_NOT_APPROVED' });
    expect(await asFirm(() => JournalEntry.countDocuments({}))).toBe(2);
  });
});

describe('reading the payout list', () => {
  test('a status filter returns only that status', async () => {
    const mr = await asFirm(() => makeMr());
    await asFirm(() => approvedPolicy());
    salesFor(mr._id, 600000);
    const { drafted } = await asFirm(() => payoutService.draftPeriod({ year: YEAR, month: MONTH, actor: draftsman }));
    await asFirm(() => payoutService.approvePayout({ payoutId: drafted[0]._id, actor: approver }));

    expect((await asFirm(() => payoutService.listPayouts({ status: 'approved' }))).map((p) => p.status)).toEqual(['approved']);
    expect(await asFirm(() => payoutService.listPayouts({ status: 'draft' }))).toEqual([]);
  });

  test('a filter value that is not one of the four statuses is refused before it reaches the driver', async () => {
    await expect(asFirm(() => payoutService.listPayouts({ status: { $ne: null } })))
      .rejects.toMatchObject({ code: 'MR_INCENTIVE_PAYOUT_STATUS_INVALID', status: 400 });
    await expect(asFirm(() => payoutService.listPayouts({ status: ['draft', 'paid'] })))
      .rejects.toMatchObject({ code: 'MR_INCENTIVE_PAYOUT_STATUS_INVALID' });
    await expect(asFirm(() => payoutService.listPayouts({ status: 'settled' })))
      .rejects.toMatchObject({ code: 'MR_INCENTIVE_PAYOUT_STATUS_INVALID' });
  });

  test('year and month filters take text, and refuse a repeated or non-numeric value', async () => {
    const mr = await asFirm(() => makeMr());
    await asFirm(() => approvedPolicy());
    salesFor(mr._id, 600000);
    await asFirm(() => payoutService.draftPeriod({ year: YEAR, month: MONTH, actor: draftsman }));

    expect(await asFirm(() => payoutService.listPayouts({ year: String(YEAR), month: String(MONTH) }))).toHaveLength(1);
    expect(await asFirm(() => payoutService.listPayouts({ year: String(YEAR + 1) }))).toEqual([]);
    await expect(asFirm(() => payoutService.listPayouts({ year: ['2026', '2025'] })))
      .rejects.toMatchObject({ code: 'MR_INCENTIVE_PAYOUT_FILTER_INVALID' });
    await expect(asFirm(() => payoutService.listPayouts({ month: 'april' })))
      .rejects.toMatchObject({ code: 'MR_INCENTIVE_PAYOUT_FILTER_INVALID' });
  });

  test('no filter at all returns every payout', async () => {
    const mr = await asFirm(() => makeMr());
    await asFirm(() => approvedPolicy());
    salesFor(mr._id, 600000);
    await asFirm(() => payoutService.draftPeriod({ year: YEAR, month: MONTH, actor: draftsman }));

    expect(await asFirm(() => payoutService.listPayouts())).toHaveLength(1);
  });
});
