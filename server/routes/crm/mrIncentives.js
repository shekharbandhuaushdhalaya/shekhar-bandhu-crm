const express = require('express');
const MedicalRepresentative = require('../../models/MedicalRepresentative');
const MrVisit = require('../../models/MrVisit');
const Doctor = require('../../models/Doctor');
const { authorize } = require('../../middleware/authorize');
const {
  requireMrOrganizationScope,
  requireMrQueryScope,
  requireMrRecordScope
} = require('../../middleware/requireMrScope');
const {
  getMRInvoicedSalesSummary,
  calculateMRLeaderboard
} = require('../../services/medicalRepService');
const { sendInternalError } = require('../../utils/sendInternalError');

const router = express.Router();

function parseReportPeriod(req, res) {
  const now = new Date();
  const month = req.query.month || (now.getMonth() + 1).toString().padStart(2, '0');
  const year = Number.parseInt(req.query.year, 10) || now.getFullYear();
  if (typeof month !== 'string' || !/^(0[1-9]|1[0-2])$/.test(month) ||
      !Number.isInteger(year) || year < 2000 || year > 2199) {
    res.status(400).json({ error: 'Invalid report month or year' });
    return null;
  }
  return {
    month,
    year,
    startDate: new Date(year, Number.parseInt(month, 10) - 1, 1, 0, 0, 0, 0),
    endDate: new Date(year, Number.parseInt(month, 10), 0, 23, 59, 59, 999)
  };
}

// GET /api/mr-incentives/calculate — invoice-backed achievement; commission remains unavailable until policy approval.
router.get('/calculate', authorize('mr:view'), requireMrQueryScope('mrId', { required: false }), async (req, res) => {
  try {
    const period = parseReportPeriod(req, res);
    if (!period) return;
    const mrFilter = req.query.mrId ? { _id: { $eq: req.query.mrId } } : { isActive: true };
    const mrs = await MedicalRepresentative.find(mrFilter).lean();
    const mrIds = mrs.map(mr => mr._id);
    const salesByMr = await getMRInvoicedSalesSummary({
      mrIds,
      startDate: period.startDate,
      endDate: period.endDate
    });

    const results = mrs.map(mr => {
      const sales = salesByMr.get(String(mr._id)) || {
        grossInvoicedSales: 0, creditNoteValue: 0, netInvoicedSales: 0, invoiceCount: 0, creditNoteCount: 0
      };
      const configuredTarget = Number(mr.targetConfig?.sales || mr.monthlyTarget || 0);
      const targetAmount = configuredTarget > 0 ? configuredTarget : null;
      return {
        mrId: mr._id,
        mrName: mr.name,
        mrCode: mr.code || 'N/A',
        territory: mr.territory || '',
        month: Number(period.month),
        year: period.year,
        targetAmount,
        actualAchievedAmount: sales.netInvoicedSales,
        grossInvoicedSales: sales.grossInvoicedSales,
        creditNoteValue: sales.creditNoteValue,
        invoiceCount: sales.invoiceCount,
        creditNoteCount: sales.creditNoteCount,
        achievementPercent: targetAmount
          ? Number(((sales.netInvoicedSales / targetAmount) * 100).toFixed(1))
          : null,
        slabCommissionPercent: null,
        incentivePayoutAmount: null,
        commissionStatus: 'policy_not_configured'
      };
    });

    res.json({
      month: Number(period.month),
      year: period.year,
      salesMetric: 'net_invoiced_sales',
      commissionPolicyConfigured: false,
      results
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/mr-incentives/:mrId/scorecard — field coverage and invoice-backed achievement.
router.get('/:mrId/scorecard', authorize('mr:view'), requireMrRecordScope(MedicalRepresentative, 'mrId', 'Medical representative', '_id'), async (req, res) => {
  try {
    const period = parseReportPeriod(req, res);
    if (!period) return;
    const mr = await MedicalRepresentative.findById(req.params.mrId).lean();
    if (!mr) return res.status(404).json({ error: 'MR not found' });

    const [assignedDoctors, visits, salesByMr] = await Promise.all([
      Doctor.find({ assignedMrId: { $eq: req.params.mrId } }).lean(),
      MrVisit.find({
        mrId: { $eq: req.params.mrId },
        date: { $gte: period.startDate, $lte: period.endDate },
        status: { $ne: 'cancelled' }
      }).lean(),
      getMRInvoicedSalesSummary({
        mrIds: [req.params.mrId],
        startDate: period.startDate,
        endDate: period.endDate
      })
    ]);

    const totalAssignedDoctors = assignedDoctors.length;
    const uniqueVisitedDoctorIds = new Set(visits.map(visit => visit.doctorId).filter(Boolean).map(String));
    const doctorCoveragePercent = totalAssignedDoctors > 0
      ? Number(((uniqueVisitedDoctorIds.size / totalAssignedDoctors) * 100).toFixed(1))
      : 0;
    const sampleVisitsCount = visits.filter(visit =>
      (visit.sampleDetails || []).some(sample => Number(sample.qty || 0) > 0) ||
      (visit.samplesGiven || []).length > 0
    ).length;
    const sampleConversionPercent = visits.length > 0
      ? Number(((sampleVisitsCount / visits.length) * 100).toFixed(1))
      : 0;
    const sales = salesByMr.get(String(req.params.mrId)) || {
      grossInvoicedSales: 0, creditNoteValue: 0, netInvoicedSales: 0, invoiceCount: 0, creditNoteCount: 0
    };
    const configuredTarget = Number(mr.targetConfig?.sales || mr.monthlyTarget || 0);
    const targetAmount = configuredTarget > 0 ? configuredTarget : null;

    res.json({
      mrId: mr._id,
      mrName: mr.name,
      month: Number(period.month),
      year: period.year,
      totalAssignedDoctors,
      uniqueVisitedDoctors: uniqueVisitedDoctorIds.size,
      doctorCoveragePercent,
      totalVisitsCount: visits.length,
      sampleVisitsCount,
      sampleVisitRatePercent: sampleConversionPercent,
      targetAmount,
      actualAchievedSales: sales.netInvoicedSales,
      grossInvoicedSales: sales.grossInvoicedSales,
      creditNoteValue: sales.creditNoteValue,
      invoiceCount: sales.invoiceCount,
      creditNoteCount: sales.creditNoteCount,
      achievementPercent: targetAmount
        ? Number(((sales.netInvoicedSales / targetAmount) * 100).toFixed(1))
        : null,
      commissionPercent: null,
      estimatedPayout: null,
      commissionStatus: 'policy_not_configured',
      salesMetric: 'net_invoiced_sales'
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/mr-incentives/leaderboard — organisation-level view; only authorised managers may request it.
router.get('/leaderboard', authorize('mr:view'), requireMrOrganizationScope(), async (req, res) => {
  try {
    const period = parseReportPeriod(req, res);
    if (!period) return;
    const result = await calculateMRLeaderboard(period.month, period.year);
    const ranked = result.leaderboard.map((item, index) => ({
      rank: index + 1,
      badge: index === 0 ? 'Gold MR' : index === 1 ? 'Silver MR' : index === 2 ? 'Bronze MR' : 'Star Achiever',
      mrId: item.mrId,
      mrName: item.name,
      headquarter: item.territory || 'HO',
      totalSales: item.totalOrderValue,
      orderEnquiryValue: item.orderEnquiryValue,
      doctorVisitsCount: item.totalVisits,
      geofenceCompliancePct: item.geofenceCompliancePct,
      targetAmount: item.monthlyTarget,
      achievementPercent: item.targetAchievementPct,
      performanceScore: item.performanceScore,
      commissionStatus: 'policy_not_configured',
      salesMetric: 'net_invoiced_sales'
    }));
    res.json(ranked);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
