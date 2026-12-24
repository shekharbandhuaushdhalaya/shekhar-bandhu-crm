const MrIncentivePayout = require('../models/MrIncentivePayout');
const MedicalRepresentative = require('../models/MedicalRepresentative');
const { calculateMrIncentive, resolveCommissionPolicy } = require('./mrIncentiveService');
const documentPostingService = require('./documentPostingService');
const { mrIncentivePostingEnabled } = require('../utils/featureFlags');
const { BusinessError } = require('../utils/httpErrors');
const { withTransaction } = require('../utils/withTransaction');

/**
 * The payout lives before the journal does.
 *
 * A month is drafted from the approved policy and the invoiced sales the screens
 * already show, approved by someone other than the person who drafted it, and only
 * then paid. Posting follows the flag: the accrual and the payment are attached to a
 * record that exists either way, so turning the flag on later does not require
 * inventing the amounts.
 */

function periodBounds(year, month) {
  const targetYear = Number.parseInt(year, 10);
  const targetMonth = Number.parseInt(month, 10);
  if (!Number.isInteger(targetYear) || targetYear < 2000 || targetYear > 2199 ||
      !Number.isInteger(targetMonth) || targetMonth < 1 || targetMonth > 12) {
    throw new BusinessError('Valid period year and month are required', { status: 400, code: 'MR_INCENTIVE_PERIOD_INVALID' });
  }
  return {
    periodYear: targetYear,
    periodMonth: targetMonth,
    periodStart: new Date(targetYear, targetMonth - 1, 1, 0, 0, 0, 0),
    periodEnd: new Date(targetYear, targetMonth, 0, 23, 59, 59, 999),
  };
}

async function draftPayoutFor({ mr, year, month, actor, session = null }) {
  const period = periodBounds(year, month);
  const policy = await resolveCommissionPolicy({
    mrId: mr._id, periodStart: period.periodStart, periodEnd: period.periodEnd, session,
  });
  if (!policy) {
    return { skipped: 'policy_not_configured', mrId: mr._id, mrName: mr.name };
  }

  const incentive = await calculateMrIncentive(mr._id, period.periodYear, period.periodMonth);
  if (!incentive || incentive.slabCommissionPercent === null) {
    return { skipped: 'no_slab_for_achievement', mrId: mr._id, mrName: mr.name };
  }
  if (!(incentive.incentivePayoutAmount > 0)) {
    return { skipped: 'nothing_earned', mrId: mr._id, mrName: mr.name };
  }

  const filter = {
    mrId: mr._id,
    periodYear: period.periodYear,
    periodMonth: period.periodMonth,
  };
  const existing = await MrIncentivePayout.findOne(filter).session(session);
  if (existing && existing.status !== 'draft') {
    return { skipped: 'already_approved_or_paid', payout: existing };
  }

  const values = {
    policyId: policy._id,
    targetAmount: incentive.targetAmount || 0,
    achievedAmount: incentive.actualAchievedAmount || 0,
    achievementPercent: incentive.achievementPercent,
    slabPercent: incentive.slabCommissionPercent,
    payoutAmount: incentive.incentivePayoutAmount,
    status: 'draft',
    createdByUserId: actor?.id || null,
    createdByName: actor?.name || '',
  };

  const payout = existing
    ? await MrIncentivePayout.findOneAndUpdate(filter, { $set: values }, { returnDocument: 'after', runValidators: true, session })
    : await MrIncentivePayout.create([{ ...filter, ...values }], { session }).then(created => created[0]);

  return { payout };
}

/** One draft per active representative for the month; the report says what was skipped and why. */
async function draftPeriod({ year, month, actor }) {
  const period = periodBounds(year, month);
  const mrs = await MedicalRepresentative.find({ isActive: true }).limit(500).lean();
  const drafted = [];
  const skipped = [];
  for (const mr of mrs) {
    const result = await draftPayoutFor({ mr, year: period.periodYear, month: period.periodMonth, actor });
    if (result.skipped) skipped.push({ mrId: result.mrId, mrName: result.mrName, reason: result.skipped });
    else drafted.push(result.payout);
  }
  return { periodYear: period.periodYear, periodMonth: period.periodMonth, drafted, skipped };
}

async function approvePayout({ payoutId, actor, env = process.env }) {
  const payout = await MrIncentivePayout.findById(payoutId);
  if (!payout) throw new BusinessError('Incentive payout not found', { status: 404, code: 'MR_INCENTIVE_PAYOUT_NOT_FOUND' });
  if (payout.status !== 'draft') throw new BusinessError('Only a draft payout can be approved', { status: 409, code: 'MR_INCENTIVE_PAYOUT_NOT_DRAFT' });
  if (payout.createdByUserId && String(payout.createdByUserId) === String(actor?.id || '')) {
    throw new BusinessError('The draftsman cannot approve their own incentive payout', { status: 403, code: 'MR_INCENTIVE_MAKER_CHECKER_REQUIRED' });
  }

  const posting = mrIncentivePostingEnabled(env);

  return withTransaction(async session => {
    let journalId = null;
    if (posting) {
      const result = await documentPostingService.postMrIncentiveAccrual({ payout, session, postedBy: actor?.id });
      journalId = result?.entry?._id || null;
    }
    return MrIncentivePayout.findOneAndUpdate(
      { _id: payout._id, status: 'draft' },
      {
        $set: {
          status: 'approved',
          approvedByUserId: actor?.id || null,
          approvedByName: actor?.name || '',
          approvedAt: new Date(),
          ledgerStatus: posting ? 'posted' : 'not_posted',
          ledgerNote: posting ? '' : 'Approved without posting: LEDGER_MR_INCENTIVE_ENABLED is off',
          accrualJournalId: journalId,
        },
      },
      { returnDocument: 'after', runValidators: true, session },
    );
  });
}

async function payPayout({ payoutId, reference, actor, env = process.env }) {
  const reason = String(reference || '').trim();
  if (reason.length < 4) throw new BusinessError('A payment reference is required', { status: 400, code: 'MR_INCENTIVE_PAYMENT_REFERENCE_REQUIRED' });

  const payout = await MrIncentivePayout.findById(payoutId);
  if (!payout) throw new BusinessError('Incentive payout not found', { status: 404, code: 'MR_INCENTIVE_PAYOUT_NOT_FOUND' });
  if (payout.status !== 'approved') throw new BusinessError('Only an approved payout can be paid', { status: 409, code: 'MR_INCENTIVE_PAYOUT_NOT_APPROVED' });

  const posting = mrIncentivePostingEnabled(env);
  const paidAt = new Date();

  return withTransaction(async session => {
    let journalId = null;
    if (posting) {
      const result = await documentPostingService.postMrIncentivePayment({
        payout: { ...payout.toObject(), paidAt, paymentReference: reason },
        date: paidAt,
        session,
        postedBy: actor?.id,
      });
      journalId = result?.entry?._id || null;
    }
    return MrIncentivePayout.findOneAndUpdate(
      { _id: payout._id, status: 'approved' },
      {
        $set: {
          status: 'paid',
          paidAt,
          paidByUserId: actor?.id || null,
          paymentReference: reason,
          paymentJournalId: journalId,
        },
      },
      { returnDocument: 'after', runValidators: true, session },
    );
  });
}

const PAYOUT_STATUSES = Object.freeze(['draft', 'approved', 'paid', 'cancelled']);

// Query strings can arrive repeated (`?status=a&status=b`), so a filter value is
// only ever taken from a constant and never from whatever shape the request had.
function periodFilterValue(raw, label) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    throw new BusinessError(`${label} must be a single value`, {
      status: 400, code: 'MR_INCENTIVE_PAYOUT_FILTER_INVALID',
    });
  }
  const parsed = Number.parseInt(String(raw), 10);
  if (!Number.isInteger(parsed)) {
    throw new BusinessError(`${label} must be a whole number`, {
      status: 400, code: 'MR_INCENTIVE_PAYOUT_FILTER_INVALID',
    });
  }
  return parsed;
}

async function listPayouts({ year, month, status } = {}) {
  const filter = {};
  const periodYear = periodFilterValue(year, 'Year');
  const periodMonth = periodFilterValue(month, 'Month');
  if (periodYear !== null) filter.periodYear = periodYear;
  if (periodMonth !== null) filter.periodMonth = periodMonth;
  if (status !== undefined && status !== null && status !== '') {
    const requested = typeof status === 'string' ? PAYOUT_STATUSES.find((candidate) => candidate === status) : undefined;
    if (!requested) {
      throw new BusinessError('Unknown payout status filter', {
        status: 400, code: 'MR_INCENTIVE_PAYOUT_STATUS_INVALID',
      });
    }
    filter.status = requested;
  }
  return MrIncentivePayout.find(filter)
    .sort({ periodYear: -1, periodMonth: -1, createdAt: -1 })
    .limit(500)
    .lean();
}

module.exports = {
  approvePayout,
  draftPeriod,
  draftPayoutFor,
  listPayouts,
  payPayout,
  periodBounds,
};
