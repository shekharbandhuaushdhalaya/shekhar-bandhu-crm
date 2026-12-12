const mongoose = require('mongoose');
const MedicalRepresentative = require('../models/MedicalRepresentative');
const MrDailyLog = require('../models/MrDailyLog');
const MrVisit = require('../models/MrVisit');
const MrExpense = require('../models/MrExpense');
const MrSampleBag = require('../models/MrSampleBag');
const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const MrSampleIssuance = require('../models/MrSampleIssuance');
const MrTourPlan = require('../models/MrTourPlan');
const { BusinessError } = require('../utils/httpErrors');

/**
 * Calculates Haversine GPS straight-line distance in meters between two lat/lng coordinates.
 */
function getHaversineDistanceInMeters(lat1, lon1, lat2, lon2) {
  const rawCoordinates = [lat1, lon1, lat2, lon2];
  if (rawCoordinates.some(value =>
    value === null || value === undefined ||
    (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === ''))
  )) return null;
  const coordinates = rawCoordinates.map(Number);
  if (!coordinates.every(Number.isFinite)) return null;
  const [latitude1, longitude1, latitude2, longitude2] = coordinates;
  if (Math.abs(latitude1) > 90 || Math.abs(latitude2) > 90 ||
      Math.abs(longitude1) > 180 || Math.abs(longitude2) > 180) return null;
  lat1 = latitude1;
  lon1 = longitude1;
  lat2 = latitude2;
  lon2 = longitude2;
  const R = 6371e3; // Earth radius in meters
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a = Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
            Math.cos(phi1) * Math.cos(phi2) *
            Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

/**
 * Summarises posted MR-attributed sales from finalized sale invoices, net of
 * finalized customer credit notes issued in the requested reporting period.
 * Visit-entered order amounts are enquiries, never booked or invoiced revenue.
 */
async function getMRInvoicedSalesSummary({ mrIds = [], startDate, endDate } = {}) {
  const ids = [...new Set((mrIds || []).map(id => String(id || '')).filter(id => /^[a-fA-F0-9]{24}$/.test(id)))];
  const empty = () => new Map(ids.map(id => [id, {
    // Backwards-compatible KPI fields are explicitly INR-only. Foreign
    // currency amounts are retained separately and never added to INR.
    grossInvoicedSales: 0, creditNoteValue: 0, netInvoicedSales: 0,
    invoiceCount: 0, creditNoteCount: 0, currency: 'INR',
    currencyBreakdown: { INR: { grossInvoicedSales: 0, creditNoteValue: 0, netInvoicedSales: 0, invoiceCount: 0, creditNoteCount: 0 } }
  }]));
  if (!ids.length) return new Map();

  const objectIds = ids;
  const attributionFilter = {
    $or: [
      { mrId: { $in: objectIds } },
      { assignedMrId: { $in: objectIds } }
    ]
  };
  const dateFilter = {};
  if (startDate) dateFilter.$gte = startDate;
  if (endDate) dateFilter.$lte = endDate;
  const invoiceFilter = {
    type: 'sale',
    isFinalized: true,
    status: { $nin: ['draft', 'cancelled', 'void'] },
    ...attributionFilter
  };
  if (Object.keys(dateFilter).length) invoiceFilter.date = dateFilter;

  const invoices = await Invoice.find(invoiceFilter)
    .select('_id mrId assignedMrId amount currency')
    .lean();

  const creditFilter = {
    type: 'credit_note',
    partyType: 'Customer',
    status: 'finalized',
    invoiceId: { $exists: true, $ne: null }
  };
  if (Object.keys(dateFilter).length) creditFilter.date = dateFilter;
  const creditNotes = await CreditNote.find(creditFilter)
    .select('invoiceId totalAmount')
    .lean();

  const creditInvoiceIds = [...new Set(creditNotes.map(note => note.invoiceId).filter(Boolean).map(String))];
  const creditInvoices = creditInvoiceIds.length
    ? await Invoice.find({
        _id: { $in: creditInvoiceIds },
        type: 'sale',
        ...attributionFilter
      }).select('_id mrId assignedMrId currency').lean()
    : [];

  const summary = empty();
  const invoiceById = new Map();
  const mrIdSet = new Set(ids);
  const attributedMrId = invoice => {
    const candidate = invoice.mrId || invoice.assignedMrId;
    const key = candidate ? String(candidate) : '';
    return mrIdSet.has(key) ? key : null;
  };

  for (const invoice of [...invoices, ...creditInvoices]) invoiceById.set(String(invoice._id), invoice);
  const ensureCurrency = (row, currency) => {
    const code = typeof currency === 'string' && /^[A-Z]{3}$/.test(currency) ? currency : 'INR';
    if (!row.currencyBreakdown[code]) {
      row.currencyBreakdown[code] = {
        grossInvoicedSales: 0, creditNoteValue: 0, netInvoicedSales: 0,
        invoiceCount: 0, creditNoteCount: 0
      };
    }
    return row.currencyBreakdown[code];
  };
  for (const invoice of invoices) {
    const key = attributedMrId(invoice);
    if (!key) continue;
    const row = summary.get(key);
    const currency = ensureCurrency(row, invoice.currency || 'INR');
    currency.grossInvoicedSales += Number(invoice.amount || 0);
    currency.invoiceCount += 1;
  }
  for (const note of creditNotes) {
    const invoice = note.invoiceId ? invoiceById.get(String(note.invoiceId)) : null;
    const key = invoice ? attributedMrId(invoice) : null;
    if (!key) continue;
    const row = summary.get(key);
    const currency = ensureCurrency(row, invoice.currency || 'INR');
    currency.creditNoteValue += Number(note.totalAmount || 0);
    currency.creditNoteCount += 1;
  }
  for (const row of summary.values()) {
    for (const currency of Object.values(row.currencyBreakdown)) {
      currency.netInvoicedSales = Number((currency.grossInvoicedSales - currency.creditNoteValue).toFixed(2));
      currency.grossInvoicedSales = Number(currency.grossInvoicedSales.toFixed(2));
      currency.creditNoteValue = Number(currency.creditNoteValue.toFixed(2));
    }
    const inr = row.currencyBreakdown.INR;
    row.grossInvoicedSales = inr.grossInvoicedSales;
    row.creditNoteValue = inr.creditNoteValue;
    row.netInvoicedSales = inr.netInvoicedSales;
    row.invoiceCount = inr.invoiceCount;
    row.creditNoteCount = inr.creditNoteCount;
  }
  return summary;
}

/**
 * Compiles a single-day Daily Call Report (DCR) for an MR.
 */
async function compileMRDailyCallReport(mrId, targetDate) {
  if (typeof mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(mrId)) throw new BusinessError('A valid medical representative identifier is required');
  if (targetDate !== undefined && (typeof targetDate !== 'string' && !(targetDate instanceof Date))) throw new BusinessError('A valid report date is required');
  const dateObj = targetDate ? new Date(targetDate) : new Date();
  const startOfDay = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate(), 0, 0, 0);
  const endOfDay = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate(), 23, 59, 59, 999);

  const mr = await MedicalRepresentative.findOne({ _id: { $eq: mrId } }).lean();
  if (!mr) return null;

  const [dailyLog, visits, expenses, sampleBag, salesSummaryByMr] = await Promise.all([
    MrDailyLog.findOne({ mrId: { $eq: mrId }, date: { $gte: startOfDay, $lte: endOfDay } }).lean(),
    MrVisit.find({ mrId: { $eq: mrId }, date: { $gte: startOfDay, $lte: endOfDay }, status: { $ne: 'cancelled' } }).populate('sampleDetails.productId', 'name').lean(),
    MrExpense.find({ mrId: { $eq: mrId }, date: { $gte: startOfDay, $lte: endOfDay } }).lean(),
    MrSampleBag.find({ mrId: { $eq: mrId } }).populate('productId', 'name').lean(),
    getMRInvoicedSalesSummary({ mrIds: [mrId], startDate: startOfDay, endDate: endOfDay })
  ]);

  const totalVisits = visits.length;
  const geofencedVisits = visits.filter(v => v.doctorVerified).length;
  const ordersTaken = visits.filter(v => v.orderTaken).length;
  const orderEnquiryValue = visits.reduce((sum, v) => sum + (v.orderTaken ? Number(v.orderAmount || 0) : 0), 0);
  const totalExpenses = expenses.filter(e => e.status === 'approved').reduce((sum, e) => sum + (e.amount || 0), 0);
  const salesSummary = salesSummaryByMr.get(String(mrId)) || {
    grossInvoicedSales: 0, creditNoteValue: 0, netInvoicedSales: 0, invoiceCount: 0, creditNoteCount: 0
  };

  return {
    mr: { id: mr._id, name: mr.name, code: mr.code, territory: mr.territory },
    date: startOfDay,
    attendance: dailyLog ? {
      status: dailyLog.status,
      checkInTime: dailyLog.checkIn?.time || null,
      checkOutTime: dailyLog.checkOut?.time || null,
      startKm: dailyLog.startKmReading || 0,
      endKm: dailyLog.endKmReading || 0,
      totalDistance: dailyLog.totalDistance || 0
    } : null,
    summary: {
      totalVisits,
      geofencedVisits,
      geofenceRatePct: totalVisits > 0 ? Number(((geofencedVisits / totalVisits) * 100).toFixed(1)) : 0,
      ordersTaken,
      orderEnquiryValue,
      totalOrderValue: salesSummary.netInvoicedSales,
      invoicedSales: salesSummary.netInvoicedSales,
      grossInvoicedSales: salesSummary.grossInvoicedSales,
      creditNoteValue: salesSummary.creditNoteValue,
      invoiceCount: salesSummary.invoiceCount,
      creditNoteCount: salesSummary.creditNoteCount,
      totalExpenses
    },
    visits,
    expenses,
    sampleBagBalance: sampleBag
  };
}

/**
 * Calculates monthly MR performance leaderboard and weighted scores.
 */
async function calculateMRLeaderboard(month, year) {
  const now = new Date();
  const qMonth = String(month || (now.getMonth() + 1).toString().padStart(2, '0')).padStart(2, '0');
  const qYear = Number.parseInt(year, 10) || now.getFullYear();
  if (!/^(0[1-9]|1[0-2])$/.test(qMonth) || !Number.isInteger(qYear) || qYear < 2000 || qYear > 2199) {
    throw new BusinessError('Invalid MR leaderboard month or year');
  }

  const startOfMonth = new Date(qYear, Number.parseInt(qMonth, 10) - 1, 1);
  const endOfMonth = new Date(qYear, Number.parseInt(qMonth, 10), 0, 23, 59, 59, 999);

  const mrs = await MedicalRepresentative.find({ isActive: true }).lean();
  const mrIds = mrs.map(m => m._id);

  const [visits, attendance, salesByMr] = await Promise.all([
    MrVisit.find({ mrId: { $in: mrIds }, date: { $gte: startOfMonth, $lte: endOfMonth }, status: { $ne: 'cancelled' } }).lean(),
    MrDailyLog.find({ mrId: { $in: mrIds }, date: { $gte: startOfMonth, $lte: endOfMonth } }).lean(),
    getMRInvoicedSalesSummary({ mrIds, startDate: startOfMonth, endDate: endOfMonth })
  ]);

  const statsMap = {};
  mrs.forEach(m => {
    statsMap[m._id.toString()] = {
      mrId: m._id,
      name: m.name,
      code: m.code,
      territory: m.territory,
      monthlyTarget: Number(m.targetConfig?.sales || m.monthlyTarget || 0) > 0 ? Number(m.targetConfig?.sales || m.monthlyTarget) : null,
      daysWorked: 0,
      totalVisits: 0,
      geofencedVisits: 0,
      ordersTaken: 0,
      orderEnquiryValue: 0,
      totalOrderValue: 0
    };
  });

  attendance.forEach(a => {
    const key = a.mrId ? a.mrId.toString() : null;
    if (key && statsMap[key]) {
      statsMap[key].daysWorked++;
    }
  });

  visits.forEach(v => {
    const key = v.mrId ? v.mrId.toString() : null;
    if (key && statsMap[key]) {
      statsMap[key].totalVisits++;
      if (v.doctorVerified) statsMap[key].geofencedVisits++;
      if (v.orderTaken) {
        statsMap[key].ordersTaken++;
        statsMap[key].orderEnquiryValue += Number(v.orderAmount || 0);
      }
    }
  });

  for (const [key, sales] of salesByMr.entries()) {
    if (statsMap[key]) {
      statsMap[key].totalOrderValue = sales.netInvoicedSales;
      statsMap[key].grossInvoicedSales = sales.grossInvoicedSales;
      statsMap[key].creditNoteValue = sales.creditNoteValue;
      statsMap[key].invoiceCount = sales.invoiceCount;
      statsMap[key].creditNoteCount = sales.creditNoteCount;
    }
  }

  const leaderboard = Object.values(statsMap).map(s => {
    const callAverage = s.daysWorked > 0 ? Number((s.totalVisits / s.daysWorked).toFixed(1)) : 0;
    const geofenceCompliancePct = s.totalVisits > 0 ? Number(((s.geofencedVisits / s.totalVisits) * 100).toFixed(1)) : 0;
    const strikeRatePct = s.totalVisits > 0 ? Number(((s.ordersTaken / s.totalVisits) * 100).toFixed(1)) : 0;
    const targetAchievementPct = s.monthlyTarget > 0
      ? Number(((s.totalOrderValue / s.monthlyTarget) * 100).toFixed(1))
      : null;
    const fieldExecutionScore = (
      (geofenceCompliancePct * 0.3) +
      (strikeRatePct * 0.2) +
      (Math.min(callAverage / 10, 1) * 100 * 0.1)
    );
    const performanceScore = Number((
      s.monthlyTarget > 0
        ? (targetAchievementPct * 0.4) + fieldExecutionScore
        : fieldExecutionScore / 0.6
    ).toFixed(1));

    return {
      ...s,
      callAverage,
      geofenceCompliancePct,
      strikeRatePct,
      targetAchievementPct,
      targetConfigured: s.monthlyTarget !== null,
      salesMetric: 'net_invoiced_sales',
      performanceScore
    };
  });

  leaderboard.sort((a, b) => b.performanceScore - a.performanceScore);

  return {
    month: qMonth,
    year: qYear,
    leaderboard
  };
}

/**
 * Calculates Planned vs Actual Beat/Tour Plan compliance for an MR.
 */
async function calculateTourPlanCompliance(mrId, month, year) {
  const now = new Date();
  const qMonth = month || (now.getMonth() + 1).toString().padStart(2, '0');
  const qYear = parseInt(year, 10) || now.getFullYear();

  const startOfMonth = new Date(qYear, parseInt(qMonth, 10) - 1, 1);
  const endOfMonth = new Date(qYear, parseInt(qMonth, 10), 0, 23, 59, 59, 999);

  if (typeof mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(mrId) ||
      typeof qMonth !== 'string' || !/^(0[1-9]|1[0-2])$/.test(qMonth) ||
      !Number.isInteger(qYear) || qYear < 2000 || qYear > 2199) throw new BusinessError('Invalid MR tour-plan report filters');
  const [tourPlan, visits] = await Promise.all([
    MrTourPlan.findOne({ mrId: { $eq: mrId }, month: { $eq: qMonth }, year: { $eq: qYear } }).lean(),
    MrVisit.find({ mrId: { $eq: mrId }, date: { $gte: startOfMonth, $lte: endOfMonth }, status: { $ne: 'cancelled' } }).lean()
  ]);

  if (!tourPlan || !tourPlan.entries || tourPlan.entries.length === 0) {
    return {
      mrId,
      month: qMonth,
      year: qYear,
      status: 'no_plan',
      totalPlannedDoctors: 0,
      visitedPlannedDoctors: 0,
      compliancePct: 0,
      entries: []
    };
  }

  let totalPlanned = 0;
  let totalVisitedPlanned = 0;

  const entryReports = tourPlan.entries.map(e => {
    const entryDate = new Date(e.date);
    const startOfEntryDay = new Date(entryDate.getFullYear(), entryDate.getMonth(), entryDate.getDate(), 0, 0, 0);
    const endOfEntryDay = new Date(entryDate.getFullYear(), entryDate.getMonth(), entryDate.getDate(), 23, 59, 59, 999);

    const dayVisits = visits.filter(v => new Date(v.date) >= startOfEntryDay && new Date(v.date) <= endOfEntryDay);
    const visitedDoctorNames = dayVisits.map(v => v.doctorName.toLowerCase());

    const plannedDoctors = e.targetDoctorNames || [];
    totalPlanned += plannedDoctors.length;

    const matchedDoctors = plannedDoctors.filter(doc => visitedDoctorNames.includes(doc.toLowerCase()));
    totalVisitedPlanned += matchedDoctors.length;

    const compliancePct = plannedDoctors.length > 0 ? Number(((matchedDoctors.length / plannedDoctors.length) * 100).toFixed(1)) : 100;

    return {
      date: e.date,
      territory: e.territory,
      plannedDoctorNames: plannedDoctors,
      actualVisitedDoctorNames: dayVisits.map(v => v.doctorName),
      matchedDoctors,
      compliancePct
    };
  });

  const overallCompliancePct = totalPlanned > 0 ? Number(((totalVisitedPlanned / totalPlanned) * 100).toFixed(1)) : 100;

  return {
    mrId,
    month: qMonth,
    year: qYear,
    status: tourPlan.status,
    totalPlannedDoctors: totalPlanned,
    visitedPlannedDoctors: totalVisitedPlanned,
    compliancePct: overallCompliancePct,
    entries: entryReports
  };
}

/**
 * Reports MR invoiced sales and cost-basis completeness. Profit and ROI remain
 * unavailable until commission policy and all sample/COGS inputs are verified.
 */
async function calculateMRProfitability(mrId, month, year) {
  const now = new Date();
  const qMonth = String(month || (now.getMonth() + 1).toString().padStart(2, '0')).padStart(2, '0');
  const qYear = Number.parseInt(year, 10) || now.getFullYear();

  if (!/^(0[1-9]|1[0-2])$/.test(qMonth) || !Number.isInteger(qYear) || qYear < 2000 || qYear > 2199) {
    throw new BusinessError('Invalid MR profitability month or year');
  }
  const startOfMonth = new Date(qYear, Number.parseInt(qMonth, 10) - 1, 1);
  const endOfMonth = new Date(qYear, Number.parseInt(qMonth, 10), 0, 23, 59, 59, 999);

  if (mrId !== undefined && mrId !== null && (typeof mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(mrId))) throw new BusinessError('Invalid medical representative identifier');
  const mrs = mrId
    ? [await MedicalRepresentative.findById(new mongoose.Types.ObjectId(mrId)).lean()].filter(Boolean)
    : await MedicalRepresentative.find({ isActive: true }).lean();
  const mrIds = mrs.map(mr => mr._id);
  const scopedFilter = {
    date: { $gte: startOfMonth, $lte: endOfMonth },
    mrId: { $in: mrIds },
    status: { $ne: 'cancelled' }
  };
  const [visits, expenses, sampleIssuances, salesByMr] = await Promise.all([
    MrVisit.find(scopedFilter).lean(),
    MrExpense.find({ ...scopedFilter, status: 'approved' }).lean(),
    MrSampleIssuance.find({
      mrId: { $in: mrIds },
      date: { $gte: startOfMonth, $lte: endOfMonth }
    }).lean(),
    getMRInvoicedSalesSummary({ mrIds, startDate: startOfMonth, endDate: endOfMonth })
  ]);

  const grossSales = [...salesByMr.values()].reduce((sum, row) => sum + row.grossInvoicedSales, 0);
  const creditNoteValue = [...salesByMr.values()].reduce((sum, row) => sum + row.creditNoteValue, 0);
  const netInvoicedSales = [...salesByMr.values()].reduce((sum, row) => sum + row.netInvoicedSales, 0);
  const totalApprovedExpenses = expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  const sampleVisits = visits.filter(visit =>
    (visit.sampleDetails || []).some(sample => Number(sample.qty || 0) > 0)
  );
  const issuedQtyByVisitProduct = new Map();
  for (const issuance of sampleIssuances) {
    if (!issuance.visitId) continue;
    const key = `${String(issuance.visitId)}:${String(issuance.productId)}`;
    issuedQtyByVisitProduct.set(key, (issuedQtyByVisitProduct.get(key) || 0) + Number(issuance.qty || 0));
  }
  const hasUnrecordedVisitHandovers = sampleVisits.some(visit =>
    (visit.sampleDetails || []).some(sample => {
      const requestedQty = Number(sample.qty || 0);
      if (!(requestedQty > 0)) return false;
      const key = `${String(visit._id)}:${String(sample.productId)}`;
      return (issuedQtyByVisitProduct.get(key) || 0) < requestedQty;
    })
  );
  const hasUncostedIssuances = sampleIssuances.some(issuance =>
    issuance.costStatus !== 'verified' || !(Number(issuance.unitCost) > 0)
  );
  const totalSampleCost = hasUnrecordedVisitHandovers || hasUncostedIssuances
    ? null
    : Number(sampleIssuances.reduce((sum, issuance) => sum + (Number(issuance.qty || 0) * Number(issuance.unitCost || 0)), 0).toFixed(2));
  const sampleCostStatus = hasUnrecordedVisitHandovers
    ? 'visit_handover_cost_not_recorded'
    : hasUncostedIssuances
      ? 'sample_issuance_unit_cost_missing'
      : sampleIssuances.length > 0
        ? 'recorded_issue_costs'
        : 'no_sample_issuances';

  // No effective-dated commission policy is configured on MR. Return unavailable
  // profit/ROI values instead of inventing a commission rate or sample unit cost.
  return {
    mrId,
    mrName: mrId ? (mrs[0]?.name || 'Unknown MR') : 'All MRs',
    month: qMonth,
    year: qYear,
    grossSales,
    creditNoteValue,
    netInvoicedSales,
    estimatedCommission: null,
    commissionStatus: 'policy_not_configured',
    totalApprovedExpenses,
    totalSampleCost,
    sampleCostStatus,
    totalInvestmentCost: null,
    netProfit: null,
    roiPct: null,
    profitabilityStatus: 'incomplete_cost_basis'
  };
}

module.exports = {
  getHaversineDistanceInMeters,
  getMRInvoicedSalesSummary,
  compileMRDailyCallReport,
  calculateMRLeaderboard,
  calculateTourPlanCompliance,
  calculateMRProfitability
};
