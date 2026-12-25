const mongoose = require('mongoose');
const Campaign = require('../models/Campaign');
const CampaignSpend = require('../models/CampaignSpend');
const documentPostingService = require('./documentPostingService');
const { BusinessError } = require('../utils/httpErrors');
const { campaignSpendPostingEnabled } = require('../utils/featureFlags');
const { withTransaction } = require('../utils/withTransaction');

/**
 * Campaign spend is a payment line, not a number on the campaign.
 *
 * Recording a line writes the evidence, posts it to marketing expense, and rebuilds the
 * campaign's `spent` total from what is left after any reversal. Deleting a line reverses
 * its journal rather than removing it, so the ledger keeps the audit trail.
 */

async function campaignOrThrow(campaignId, session = null) {
  const campaign = await Campaign.findById(campaignId).session(session);
  if (!campaign) throw new BusinessError('Campaign not found', { status: 404, code: 'CAMPAIGN_NOT_FOUND' });
  return campaign;
}

/**
 * A line is posted when it carries a journal entry. The flag decides whether one is
 * written, so the reader never has to know which mode recorded the line.
 */
function withPostedFlag(line) {
  const plain = typeof line.toObject === 'function' ? line.toObject() : line;
  return { ...plain, posted: Boolean(plain.journalEntryId) };
}

/** Reversed lines drop out; the firm filter is added by the tenant plugin. */
function postedSpendMatch(campaignId) {
  return [
    { $match: { campaignId: new mongoose.Types.ObjectId(String(campaignId)), ledgerStatus: 'posted' } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ];
}

/** The campaign total is derived: a reversed line no longer counts against the budget. */
async function rebuildSpent(campaignId, session = null) {
  const [totals] = await CampaignSpend.aggregate(postedSpendMatch(campaignId)).session(session);
  const spent = Math.round((totals?.total || 0) * 100) / 100;
  await Campaign.updateOne({ _id: campaignId }, { $set: { spent } }, { session });
  return spent;
}

async function recordSpend({ campaignId, amount, date, vendorName, paymentMode, reference, notes, actor, env }) {
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) {
    throw new BusinessError('A positive spend amount is required', { status: 400, code: 'CAMPAIGN_SPEND_AMOUNT_INVALID' });
  }

  return withTransaction(async session => {
    const campaign = await campaignOrThrow(campaignId, session);

    const [spend] = await CampaignSpend.create([{
      campaignId: campaign._id,
      amount: Math.round(value * 100) / 100,
      date: date ? new Date(date) : new Date(),
      vendorName: vendorName || '',
      paymentMode: paymentMode || 'bank_transfer',
      reference: reference || '',
      notes: notes || '',
      createdByUserId: actor?.id || null,
      createdByName: actor?.name || '',
    }], { session });

    // The line is the evidence of the payment either way. The flag only decides whether
    // the ledger hears about it now, or when the accountant turns posting on.
    if (campaignSpendPostingEnabled(env)) {
      const posting = await documentPostingService.postGeneralExpense({
        expense: {
          _id: spend._id,
          amount: spend.amount,
          category: 'marketing',
          paymentMode: spend.paymentMode,
          date: spend.date,
          expenseNo: `CMP/${String(campaign._id).slice(-6)}`,
          title: campaign.name,
          vendorName: spend.vendorName,
        },
        session,
        postedBy: actor?.id || null,
      });

      spend.journalEntryId = posting?.entry?._id || null;
      await spend.save({ session });
    }

    await rebuildSpent(campaign._id, session);
    return withPostedFlag(spend);
  });
}

async function reverseSpend({ campaignId, spendId, reason, actor }) {
  const trimmed = String(reason || '').trim();
  if (trimmed.length < 10) {
    throw new BusinessError('A reversal reason of at least ten characters is required', { status: 400, code: 'CAMPAIGN_SPEND_REASON_REQUIRED' });
  }

  return withTransaction(async session => {
    const spend = await CampaignSpend.findOne({ _id: spendId, campaignId }).session(session);
    if (!spend) throw new BusinessError('Campaign spend not found', { status: 404, code: 'CAMPAIGN_SPEND_NOT_FOUND' });
    if (spend.ledgerStatus === 'reversed') {
      throw new BusinessError('This spend line is already reversed', { status: 409, code: 'CAMPAIGN_SPEND_ALREADY_REVERSED' });
    }

    // A line recorded while posting was off has no journal to reverse.
    if (spend.journalEntryId) {
      await documentPostingService.reverseDocument({
        sourceType: 'expense',
        sourceId: spend._id,
        reason: trimmed,
        postedBy: actor?.id || null,
        session,
      });
    }

    spend.ledgerStatus = 'reversed';
    spend.reversedAt = new Date();
    spend.reversedBy = actor?.id || null;
    spend.reversalReason = trimmed;
    await spend.save({ session });

    await rebuildSpent(spend.campaignId, session);
    return withPostedFlag(spend);
  });
}

async function listSpend({ campaignId }) {
  const [lines, totals] = await Promise.all([
    CampaignSpend.find({ campaignId }).sort({ date: -1, createdAt: -1 }).limit(200).lean().then(rows => rows.map(withPostedFlag)),
    CampaignSpend.aggregate(postedSpendMatch(campaignId)),
  ]);
  return { lines, totalSpent: Math.round((totals[0]?.total || 0) * 100) / 100 };
}

module.exports = {
  listSpend,
  rebuildSpent,
  recordSpend,
  reverseSpend,
};
