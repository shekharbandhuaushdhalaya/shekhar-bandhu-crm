const MedicalRepresentative = require('../models/MedicalRepresentative');
const CommissionRule = require('../models/CommissionRule');
const { getMRInvoicedSalesSummary } = require('./medicalRepService');
const { BusinessError } = require('../utils/httpErrors');

/**
 * The approved policy that prices this representative's month, if one exists.
 *
 * Only an approved and active rule counts, and only one that covers the whole period.
 * A rule scoped to a product or a customer cannot price a month of sales, so it is not
 * a candidate here; picking the person-specific rule over the firm-wide one when both
 * apply is the only preference that matters.
 */
async function resolveCommissionPolicy({ mrId, periodStart, periodEnd, session = null }) {
  const rules = await CommissionRule.find({
    approvalStatus: 'approved',
    active: true,
    appliesTo: { $in: ['mr', 'all'] },
    productId: null,
    customerId: null,
    validFrom: { $lte: periodEnd },
    $and: [
      { $or: [{ validUntil: null }, { validUntil: { $gte: periodStart } }] },
      { $or: [{ personId: null }, { personId: String(mrId) }] },
    ],
  }).limit(50).session(session).lean();

  return rules.find(rule => String(rule.personId || '') === String(mrId))
    || rules.find(rule => !rule.personId)
    || null;
}

/** The rate a policy pays at this achieved amount: the slab that contains it, or its flat percent. */
function calculateCommissionSlabPercent(policy, achievedAmount) {
  if (!policy) return null;
  const slabs = Array.isArray(policy.slabs) ? policy.slabs : [];
  if (!slabs.length) return Number.isFinite(Number(policy.percent)) ? Number(policy.percent) : null;
  const achieved = Number(achievedAmount) || 0;
  const slab = slabs.find(item => {
    const min = Number(item.min);
    const max = item.max === null || item.max === undefined ? Number.POSITIVE_INFINITY : Number(item.max);
    return achieved >= min && achieved <= max;
  });
  return slab ? Number(slab.percent) : null;
}

function roundRupees(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

async function calculateMrIncentive(mrId, year, month) {
  const targetMonth = Number.parseInt(month, 10);
  const targetYear = Number.parseInt(year, 10);
  const mrIdString = mrId && typeof mrId.toString === 'function' ? mrId.toString() : '';
  if (!/^[a-fA-F0-9]{24}$/.test(mrIdString) ||
      !Number.isInteger(targetMonth) || targetMonth < 1 || targetMonth > 12 ||
      !Number.isInteger(targetYear) || targetYear < 2000 || targetYear > 2199) {
    throw new BusinessError('Valid MR identifier, month and year are required');
  }

  const startDate = new Date(targetYear, targetMonth - 1, 1, 0, 0, 0, 0);
  const endDate = new Date(targetYear, targetMonth, 0, 23, 59, 59, 999);
  const mr = await MedicalRepresentative.findById(mrIdString).lean();
  if (!mr) return null;

  const salesByMr = await getMRInvoicedSalesSummary({
    mrIds: [mrIdString],
    startDate,
    endDate
  });
  const sales = salesByMr.get(mrIdString) || {
    grossInvoicedSales: 0,
    creditNoteValue: 0,
    netInvoicedSales: 0,
    invoiceCount: 0,
    creditNoteCount: 0
  };
  const configuredTarget = Number(mr.targetConfig?.sales || mr.monthlyTarget || 0);
  const targetAmount = configuredTarget > 0 ? configuredTarget : null;
  const achievementPercent = targetAmount
    ? Number(((sales.netInvoicedSales / targetAmount) * 100).toFixed(1))
    : null;

  const policy = await resolveCommissionPolicy({ mrId: mrIdString, periodStart: startDate, periodEnd: endDate });
  const slabCommissionPercent = calculateCommissionSlabPercent(policy, sales.netInvoicedSales);
  const incentivePayoutAmount = slabCommissionPercent === null
    ? null
    : roundRupees((sales.netInvoicedSales * slabCommissionPercent) / 100);

  return {
    targetAmount,
    actualAchievedAmount: sales.netInvoicedSales,
    grossInvoicedSales: sales.grossInvoicedSales,
    creditNoteValue: sales.creditNoteValue,
    invoiceCount: sales.invoiceCount,
    creditNoteCount: sales.creditNoteCount,
    achievementPercent,
    slabCommissionPercent,
    incentivePayoutAmount,
    policyId: policy ? policy._id : null,
    policyName: policy ? policy.name : '',
    commissionStatus: policy ? 'configured' : 'policy_not_configured'
  };
}

module.exports = {
  calculateCommissionSlabPercent,
  calculateMrIncentive,
  resolveCommissionPolicy,
};
