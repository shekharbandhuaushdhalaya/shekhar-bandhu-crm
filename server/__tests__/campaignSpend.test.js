process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-campaign-spend-secret-123456';

const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const Campaign = require('../models/Campaign');
const CampaignSpend = require('../models/CampaignSpend');
const JournalEntry = require('../models/JournalEntry');
const { runWithTenant } = require('../utils/tenantContext');
const campaignSpendService = require('../services/campaignSpendService');

jest.setTimeout(60000);

let replSet;
const firmId = new mongoose.Types.ObjectId();
const asFirm = (fn) => runWithTenant({ firmId }, fn);
const actor = { id: new mongoose.Types.ObjectId().toString(), name: 'Marketing Lead' };

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(replSet.getUri());
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

beforeEach(async () => {
  await Promise.all([Campaign.deleteMany({}), CampaignSpend.deleteMany({}), JournalEntry.deleteMany({})]);
});

async function campaign(overrides = {}) {
  return Campaign.create({ name: 'Monsoon clinic push', platform: 'whatsapp', budget: 50000, ...overrides });
}

describe('campaign spend', () => {
  test('recording a payment posts marketing expense and rebuilds the campaign total', async () => {
    const c = await asFirm(() => campaign());

    const spend = await asFirm(() => campaignSpendService.recordSpend({
      campaignId: c._id, amount: 12500.5, vendorName: 'Meta Ads', actor,
    }));

    expect(spend.journalEntryId).toBeTruthy();
    const entry = await asFirm(() => JournalEntry.findById(spend.journalEntryId).lean());
    expect(entry.sourceType).toBe('expense');
    expect(entry.totalMinor).toBe(1250050);
    const debit = entry.lines.find(line => line.debitMinor > 0);
    const credit = entry.lines.find(line => line.creditMinor > 0);
    expect(debit.accountCode).toBe('5380');
    expect(['1020', '1010']).toContain(credit.accountCode);

    const refreshed = await asFirm(() => Campaign.findById(c._id).lean());
    expect(refreshed.spent).toBe(12500.5);
  });

  test('several lines add up, and a reversal takes one back out and reverses its journal', async () => {
    const c = await asFirm(() => campaign());
    const first = await asFirm(() => campaignSpendService.recordSpend({ campaignId: c._id, amount: 10000, actor }));
    await asFirm(() => campaignSpendService.recordSpend({ campaignId: c._id, amount: 4000, actor }));

    expect((await asFirm(() => Campaign.findById(c._id).lean())).spent).toBe(14000);

    await asFirm(() => campaignSpendService.reverseSpend({
      campaignId: c._id, spendId: first._id, reason: 'invoice raised against the wrong campaign', actor,
    }));

    expect((await asFirm(() => Campaign.findById(c._id).lean())).spent).toBe(4000);
    const entry = await asFirm(() => JournalEntry.findOne({ sourceType: 'expense', sourceId: String(first._id) }).lean());
    expect(entry.status).toBe('reversed');

    const { lines, totalSpent } = await asFirm(() => campaignSpendService.listSpend({ campaignId: c._id }));
    expect(lines).toHaveLength(2);
    expect(totalSpent).toBe(4000);
  });

  test('a reversal needs a substantive reason and cannot run twice', async () => {
    const c = await asFirm(() => campaign());
    const spend = await asFirm(() => campaignSpendService.recordSpend({ campaignId: c._id, amount: 5000, actor }));

    await expect(asFirm(() => campaignSpendService.reverseSpend({
      campaignId: c._id, spendId: spend._id, reason: 'wrong', actor,
    }))).rejects.toMatchObject({ code: 'CAMPAIGN_SPEND_REASON_REQUIRED' });

    await asFirm(() => campaignSpendService.reverseSpend({
      campaignId: c._id, spendId: spend._id, reason: 'duplicate entry in the media invoice', actor,
    }));
    await expect(asFirm(() => campaignSpendService.reverseSpend({
      campaignId: c._id, spendId: spend._id, reason: 'duplicate entry in the media invoice', actor,
    }))).rejects.toMatchObject({ code: 'CAMPAIGN_SPEND_ALREADY_REVERSED' });
  });

  test('an amount of zero or less is refused before anything is written', async () => {
    const c = await asFirm(() => campaign());
    await expect(asFirm(() => campaignSpendService.recordSpend({ campaignId: c._id, amount: 0, actor })))
      .rejects.toMatchObject({ code: 'CAMPAIGN_SPEND_AMOUNT_INVALID' });
    expect(await asFirm(() => CampaignSpend.countDocuments({}))).toBe(0);
  });

  test('a spend line against a campaign that does not exist is refused', async () => {
    await expect(asFirm(() => campaignSpendService.recordSpend({
      campaignId: new mongoose.Types.ObjectId(), amount: 100, actor,
    }))).rejects.toMatchObject({ code: 'CAMPAIGN_NOT_FOUND' });
  });
});
