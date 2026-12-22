const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');
const SystemSettings = require('../models/SystemSettings');
const { financialYearIST, financialYearBoundsIST } = require('../utils/istDate');
const { SECTIONS, evaluateWithholding, hasValidPan, money } = require('../utils/vendorTds');

/** The FY label a date belongs to; the April boundary itself lives in utils/istDate.js. */
function financialYearOf(date = new Date()) {
  return financialYearIST(date);
}

/** A year label the screen can trust: either the one asked for, or the one it is in. */
function normaliseYearLabel(label, asOf = new Date()) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(label || ''));
  if (!match) return financialYearOf(asOf);
  const startYear = Number(match[1]);
  if (startYear < 2000 || startYear > 2100) return financialYearOf(asOf);
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

/** The bounds a FY label names. Call through `normaliseYearLabel` first. */
function financialYearBounds(label) {
  const startYear = Number(String(label).slice(0, 4));
  return financialYearBoundsIST(new Date(Date.UTC(startYear, 6, 1)));
}

async function loadBuyerTurnover() {
  const settings = await SystemSettings.findOne({ key: 'company_config' })
    .select('previousYearTurnover tdsTcsEnabled')
    .lean();
  const turnover = settings?.previousYearTurnover;
  return {
    buyerTurnover: typeof turnover === 'number' && Number.isFinite(turnover) ? turnover : null,
    enabled: settings?.tdsTcsEnabled === true,
  };
}

/**
 * Vendor-wise TDS for a financial year, from what the ledger already holds: payments for
 * 194C and 194J, invoice value for 194Q. Nothing is withheld by posting yet, so
 * `deductedThisYear` is always zero and every row is the amount a run would withhold.
 */
async function loadVendorTdsYear({ financialYear, vendors = [], asOf = new Date() } = {}) {
  const year = normaliseYearLabel(financialYear, asOf);
  const { start, end } = financialYearBounds(year);
  const window = { $gte: start, $lte: asOf < end ? asOf : end };
  const { buyerTurnover, enabled } = await loadBuyerTurnover();

  const rows = [];
  for (const vendor of vendors) {
    const config = SECTIONS[vendor.tdsSection];
    if (!config) continue;

    const [paid, purchased] = await Promise.all([
      Payment.aggregate([
        {
          $match: {
            type: 'make',
            partyType: 'Vendor',
            partyId: vendor._id,
            status: 'active',
            date: window,
          },
        },
        { $group: { _id: null, total: { $sum: '$amount' }, largest: { $max: '$amount' } } },
      ]),
      Invoice.aggregate([
        {
          $match: {
            type: 'purchase',
            isFinalized: true,
            status: { $ne: 'cancelled' },
            vendorId: vendor._id,
            date: window,
          },
        },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
    ]);

    const paidThisYear = money(paid[0]?.total);
    const largestPayment = money(paid[0]?.largest);
    const purchaseThisYear = money(purchased[0]?.total);
    const decision = evaluateWithholding({
      vendor,
      paymentsThisYear: paidThisYear,
      largestPayment,
      purchasesThisYear: purchaseThisYear,
      deductedThisYear: 0,
      buyerTurnover,
    });

    rows.push({
      vendorId: vendor._id,
      vendorName: vendor.company || vendor.name || vendor.displayName || 'Unnamed vendor',
      pan: vendor.pan || '',
      hasPan: hasValidPan(vendor.pan),
      section: config.section,
      sectionKey: vendor.tdsSection,
      label: config.label,
      deducteeType: vendor.deducteeType || 'company',
      rate: decision.rate,
      paid: config.basis === 'payments' ? paidThisYear : 0,
      purchased: purchaseThisYear,
      taxableAmount: decision.taxableAmount,
      deduction: money(decision.deduction),
      applicable: decision.applicable,
      reason: decision.reason,
    });
  }

  rows.sort((a, b) => b.deduction - a.deduction || a.vendorName.localeCompare(b.vendorName));

  const totals = rows.reduce(
    (sum, row) => ({
      vendors: sum.vendors + (row.applicable ? 1 : 0),
      taxableAmount: money(sum.taxableAmount + row.taxableAmount),
      deduction: money(sum.deduction + row.deduction),
    }),
    { vendors: 0, taxableAmount: 0, deduction: 0 },
  );

  return {
    financialYear: year,
    from: start,
    to: end,
    asOf,
    enabled,
    buyerTurnover,
    /** Posting does not withhold yet, so every figure here is what a run would deduct. */
    withheld: false,
    rows,
    totals,
  };
}

module.exports = { financialYearOf, normaliseYearLabel, financialYearBounds, loadVendorTdsYear };
