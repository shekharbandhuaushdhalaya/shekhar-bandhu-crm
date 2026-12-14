const MedicalRepresentative = require('../models/MedicalRepresentative');
const { getMRInvoicedSalesSummary } = require('./medicalRepService');
const { BusinessError } = require('../utils/httpErrors');

// No commission slab is active until the organisation configures and approves
// an effective-dated policy. Returning null prevents a hard-coded rate from
// being presented as an earned or payable incentive.
function calculateCommissionSlabPercent() {
  return null;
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

  return {
    targetAmount,
    actualAchievedAmount: sales.netInvoicedSales,
    grossInvoicedSales: sales.grossInvoicedSales,
    creditNoteValue: sales.creditNoteValue,
    invoiceCount: sales.invoiceCount,
    creditNoteCount: sales.creditNoteCount,
    achievementPercent,
    slabCommissionPercent: null,
    incentivePayoutAmount: null,
    commissionStatus: 'policy_not_configured'
  };
}

module.exports = {
  calculateCommissionSlabPercent,
  calculateMrIncentive
};
