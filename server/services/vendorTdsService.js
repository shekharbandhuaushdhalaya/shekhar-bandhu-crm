const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');
const Vendor = require('../models/Vendor');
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

async function loadBuyerTurnover(session = null) {
  const query = SystemSettings.findOne({ key: 'company_config' })
    .select('previousYearTurnover tdsTcsEnabled')
    .lean();
  const settings = await (session ? query.session(session) : query);
  const turnover = settings?.previousYearTurnover;
  return {
    buyerTurnover: typeof turnover === 'number' && Number.isFinite(turnover) ? turnover : null,
    enabled: settings?.tdsTcsEnabled === true,
  };
}

const EMPTY = { paid: 0, withheld: 0, largestPayment: 0, purchased: 0 };

/**
 * What the ledger says about these vendors for the year: paid, already withheld, the
 * largest single settled payment (194C's ₹30,000 floor is per payment), and the year's
 * invoice value (what 194Q measures). Two aggregated reads, whatever the vendor count.
 */
async function loadYearToDate(vendorIds, { asOf = new Date(), session = null } = {}) {
  const ids = (vendorIds || []).filter(Boolean);
  const year = financialYearOf(asOf);
  const { start, end } = financialYearBounds(year);
  const window = { $gte: start, $lte: asOf < end ? asOf : end };
  const byVendor = new Map();
  if (!ids.length) return { financialYear: year, from: start, to: end, byVendor };

  const payments = Payment.aggregate([
    { $match: { type: 'make', partyType: 'Vendor', partyId: { $in: ids }, status: 'active', date: window } },
    {
      $group: {
        _id: '$partyId',
        // The tax base is what the vendor was credited, not what the bank released.
        paid: { $sum: { $add: ['$amount', { $ifNull: ['$tdsAmount', 0] }] } },
        withheld: { $sum: { $ifNull: ['$tdsAmount', 0] } },
        largestPayment: { $max: { $add: ['$amount', { $ifNull: ['$tdsAmount', 0] }] } },
      },
    },
  ]);
  const purchases = Invoice.aggregate([
    {
      $match: {
        type: 'purchase',
        isFinalized: true,
        status: { $ne: 'cancelled' },
        vendorId: { $in: ids },
        date: window,
      },
    },
    { $group: { _id: '$vendorId', purchased: { $sum: '$amount' } } },
  ]);

  const [paidRows, purchaseRows] = await Promise.all([
    session ? payments.session(session) : payments,
    session ? purchases.session(session) : purchases,
  ]);

  for (const row of paidRows) {
    byVendor.set(String(row._id), {
      ...EMPTY,
      paid: money(row.paid),
      withheld: money(row.withheld),
      largestPayment: money(row.largestPayment),
    });
  }
  for (const row of purchaseRows) {
    const key = String(row._id);
    byVendor.set(key, { ...(byVendor.get(key) || EMPTY), purchased: money(row.purchased) });
  }
  return { financialYear: year, from: start, to: end, byVendor };
}

/**
 * Vendor-wise TDS for a financial year, as the year's liability: what it owes in total and
 * what has already been withheld against it. `outstanding` is the difference, which is what
 * the next payment has to catch up on.
 */
async function loadVendorTdsYear({ financialYear, vendors = [], asOf = new Date() } = {}) {
  const year = normaliseYearLabel(financialYear, asOf);
  const { buyerTurnover, enabled } = await loadBuyerTurnover();
  const bounds = financialYearBounds(year);
  const { from, to, byVendor } = await loadYearToDate(
    vendors.map(vendor => vendor._id),
    { asOf: asOf < bounds.end ? asOf : bounds.end },
  );

  const rows = [];
  for (const vendor of vendors) {
    const config = SECTIONS[vendor.tdsSection];
    if (!config) continue;

    const ledger = byVendor.get(String(vendor._id)) || EMPTY;
    const decision = evaluateWithholding({
      vendor,
      paymentsThisYear: ledger.paid,
      largestPayment: ledger.largestPayment,
      purchasesThisYear: ledger.purchased,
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
      paid: config.basis === 'payments' ? ledger.paid : 0,
      purchased: ledger.purchased,
      taxableAmount: decision.taxableAmount,
      deduction: money(decision.deduction),
      withheld: ledger.withheld,
      outstanding: money(Math.max(0, decision.deduction - ledger.withheld)),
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
      withheld: money(sum.withheld + row.withheld),
      outstanding: money(sum.outstanding + row.outstanding),
    }),
    { vendors: 0, taxableAmount: 0, deduction: 0, withheld: 0, outstanding: 0 },
  );

  return {
    financialYear: year,
    from,
    to,
    asOf,
    enabled,
    buyerTurnover,
    withheld: totals.withheld > 0,
    rows,
    totals,
  };
}

/**
 * What a run would withhold from each vendor, before it posts.
 *
 * The year's tax is recomputed with this run's payments included and the amount already
 * withheld subtracted, so a shortfall from an earlier run is caught up here rather than
 * never. The deduction never exceeds the payment itself: withholding more than is being
 * paid would mean asking the vendor for money.
 */
async function planRunWithholding({ groups = [], asOf = new Date(), session = null } = {}) {
  const { enabled, buyerTurnover } = await loadBuyerTurnover(session);
  const rows = (groups || []).map(group => ({
    vendorId: group.vendorId || null,
    vendorName: group.vendorName || 'Unnamed vendor',
    gross: money(group.amount),
    section: 'none',
    rate: 0,
    tds: 0,
    net: money(group.amount),
    pan: '',
    reason: enabled ? 'No TDS section on the vendor master.' : 'TDS is off for this firm, so nothing is withheld.',
  }));
  if (!enabled || !rows.length) return { enabled, buyerTurnover, rows, total: 0 };

  const vendorIds = rows.map(row => row.vendorId).filter(Boolean);
  const vendors = await Vendor.find({ _id: { $in: vendorIds } })
    .select('name company displayName pan tdsSection deducteeType')
    .limit(500)
    .session(session)
    .lean();
  const byId = new Map(vendors.map(vendor => [String(vendor._id), vendor]));
  const { byVendor } = await loadYearToDate(vendorIds, { asOf, session });

  let total = 0;
  for (const row of rows) {
    const vendor = byId.get(String(row.vendorId));
    if (!vendor || !SECTIONS[vendor.tdsSection]) continue;
    const ledger = byVendor.get(String(row.vendorId)) || EMPTY;
    const decision = evaluateWithholding({
      vendor,
      paymentsThisYear: money(ledger.paid + row.gross),
      largestPayment: Math.max(ledger.largestPayment, row.gross),
      purchasesThisYear: ledger.purchased,
      deductedThisYear: ledger.withheld,
      buyerTurnover,
    });
    const tds = money(Math.min(decision.deduction, row.gross));
    Object.assign(row, {
      section: decision.section,
      rate: decision.rate,
      tds,
      net: money(row.gross - tds),
      pan: vendor.pan || '',
      reason: decision.reason,
    });
    total = money(total + tds);
  }

  return { enabled, buyerTurnover, rows, total };
}

module.exports = {
  financialYearOf,
  normaliseYearLabel,
  financialYearBounds,
  loadBuyerTurnover,
  loadYearToDate,
  loadVendorTdsYear,
  planRunWithholding,
};
