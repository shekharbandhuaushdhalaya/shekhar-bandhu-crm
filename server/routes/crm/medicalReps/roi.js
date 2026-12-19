const express = require('express');
const MedicalRepresentative = require('../../../models/MedicalRepresentative');
const MrVisit = require('../../../models/MrVisit');
const { authorize } = require('../../../middleware/authorize');
const { calculateMRLeaderboard } = require('../../../services/medicalRepService');
const { calculateMRProfitability } = require('../../../services/medicalRepService');
const { requireMrOrganizationScope } = require('../../../middleware/requireMrScope');
const { requireMrQueryScope } = require('../../../middleware/requireMrScope');
const { requireMrRecordScope } = require('../../../middleware/requireMrScope');
const { sendInternalError } = require('../../../utils/sendInternalError');

const router = express.Router();

// ─── MR P&L / ROI Dashboard ───

// GET /api/medical-reps/roi-dashboard — reports invoice-backed sales and cost-basis completeness.
// GET /api/medical-reps/:id/sample-roi — reports MR-attributed doctor invoices and recorded sample costs.
// ROI remains null until sample-to-invoice attribution policy is explicitly approved.
router.get('/:id/sample-roi', authorize('mr:view'), requireMrRecordScope(MedicalRepresentative, 'id', 'Medical representative', '_id'), async (req, res) => {
  try {
    const Invoice = require('../../../models/Invoice');
    const CreditNote = require('../../../models/CreditNote');
    const MrSampleIssuance = require('../../../models/MrSampleIssuance');
    const SampleConversion = require('../../../models/SampleConversion');
    const Doctor = require('../../../models/Doctor');
    const mrId = req.params.id;
    const mr = await MedicalRepresentative.findById(mrId).lean();
    if (!mr) return res.status(404).json({ error: 'MR not found' });

    // Doctor attribution and sample-cost evidence are independent reads. Load them
    // together; invoice matching depends on the doctor identities returned here.
    const [doctors, issuances, conversions, visitHandovers] = await Promise.all([
      Doctor.find({ assignedMrId: { $eq: mrId } }).lean(),
      MrSampleIssuance.find({ mrId: { $eq: mrId } }).lean(),
      SampleConversion.find({ mrId: { $eq: mrId } }).lean(),
      // unbounded-ok: one rep's own visits
      MrVisit.find({
        mrId: { $eq: mrId },
        sampleDetails: { $elemMatch: { qty: { $gt: 0 } } }
      }).select('_id').lean()
    ]);
    const docIds = doctors.map(doctor => doctor._id);
    const docNames = doctors.map(doctor => String(doctor.name || '').trim()).filter(Boolean);
    const doctorInvoiceMatch = [
      ...(docIds.length ? [{ prescribingDoctorId: { $in: docIds } }] : []),
      ...(docNames.length ? [{ doctorName: { $in: docNames } }] : [])
    ];
    const invoiceQuery = doctorInvoiceMatch.length
      // unbounded-ok: the doctor list above bounds the ids and names this matches
      ? Invoice.find({
          type: 'sale',
          isFinalized: true,
          status: { $nin: ['draft', 'cancelled', 'void'] },
          $and: [
            { $or: [{ mrId: { $eq: mrId } }, { assignedMrId: { $eq: mrId } }] },
            { $or: doctorInvoiceMatch }
          ]
        }).select('_id amount').lean()
      : Promise.resolve([]);
    const invoices = await invoiceQuery;

    const invoiceIds = invoices.map(invoice => invoice._id);
    const creditNotes = invoiceIds.length
      ? await CreditNote.find({
          type: 'credit_note',
          partyType: 'Customer',
          status: 'finalized',
          invoiceId: { $in: invoiceIds }
        }).select('totalAmount').lean()
      : [];
    const grossInvoicedSales = invoices.reduce((sum, invoice) => sum + Number(invoice.amount || 0), 0);
    const creditNoteValue = creditNotes.reduce((sum, note) => sum + Number(note.totalAmount || 0), 0);
    const netInvoicedSales = Number((grossInvoicedSales - creditNoteValue).toFixed(2));
    const convertedRecords = conversions.filter(conversion => conversion.conversionStatus === 'converted');
    const pendingRecords = conversions.filter(conversion => conversion.conversionStatus === 'pending');
    const reportedConversionValue = convertedRecords.reduce((sum, conversion) =>
      sum + Number(conversion.prescriptionOrderAmount || 0), 0);
    const hasUncostedIssuances = issuances.some(issuance => !(Number(issuance.unitCost) > 0));
    const hasUncostedConversions = conversions.length > 0 && issuances.length === 0;
    const sampleCostComplete = visitHandovers.length === 0 && !hasUncostedIssuances && !hasUncostedConversions;
    const totalSampleCost = sampleCostComplete
      ? Number(issuances.reduce((sum, issuance) => sum + (Number(issuance.qty || 0) * Number(issuance.unitCost || 0)), 0).toFixed(2))
      : null;

    res.json({
      mrId,
      mrName: mr.name,
      doctorCount: doctors.length,
      totalSampleCost,
      sampleCostComplete,
      sampleIssuanceCount: issuances.length,
      sampleVisitHandoverCount: visitHandovers.length,
      reportedConversionValue: Number(reportedConversionValue.toFixed(2)),
      convertedRecordsCount: convertedRecords.length,
      pendingRecordsCount: pendingRecords.length,
      grossInvoicedSales: Number(grossInvoicedSales.toFixed(2)),
      creditNoteValue: Number(creditNoteValue.toFixed(2)),
      netInvoicedSales,
      invoiceCount: invoices.length,
      totalRxRevenue: null,
      roiRatio: null,
      roiStatus: 'sample_attribution_policy_not_configured'
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.get('/roi-dashboard', authorize('mr:view'), requireMrQueryScope('mrId', { required: false }), async (req, res) => {
  try {
    const { mrId, month, year } = req.query;
    const report = await calculateMRProfitability(mrId, month, year);
    res.json(report);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/medical-reps/analytics/leaderboard — Rank MRs by total doctor visits, sales volume, and calls
router.get('/analytics/leaderboard', authorize('mr:view'), requireMrOrganizationScope(), async (req, res) => {
  try {
    const result = await calculateMRLeaderboard(req.query.month, req.query.year);
    const leaderboard = result.leaderboard.map((item, index) => ({
      rank: index + 1,
      mrId: item.mrId,
      name: item.name,
      code: item.code || 'N/A',
      headquarter: item.territory || '',
      totalVisits: item.totalVisits,
      totalSalesVolume: item.totalOrderValue,
      orderEnquiryValue: item.orderEnquiryValue,
      creditNoteValue: item.creditNoteValue || 0,
      salesInvoicesCount: item.invoiceCount || 0,
      geofenceCompliancePct: item.geofenceCompliancePct,
      targetAmount: item.monthlyTarget,
      achievementPercent: item.targetAchievementPct,
      commissionStatus: 'policy_not_configured',
      salesMetric: 'net_invoiced_sales',
      performanceScore: item.performanceScore
    }));
    res.json(leaderboard);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});router.get('/analytics/territory-heatmap', authorize('mr:view'), requireMrOrganizationScope(), async (req, res) => {
  try {
    // One row per city: how many visits, what they were worth, and where they
    // were. The whole visit history never needs to leave the database for this.
    const cities = await MrVisit.aggregate([
      { $match: { status: { $in: ['checked_in', 'checked_out'] } } },
      {
        $group: {
          _id: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$city', ''] } }, 0] }, '$city', 'Varanasi'] },
          totalVisits: { $sum: 1 },
          totalOrdersAmount: { $sum: { $convert: { input: { $ifNull: ['$orderAmount', 0] }, to: 'double', onError: 0, onNull: 0 } } },
          coordinates: {
            $push: {
              $cond: [
                { $and: [{ $ne: [{ $ifNull: ['$latitude', null] }, null] }, { $ne: [{ $ifNull: ['$longitude', null] }, null] }] },
                { lat: '$latitude', lng: '$longitude' },
                '$$REMOVE',
              ],
            },
          },
        },
      },
    ]);
    const cityMap = new Map(cities.map(city => [city._id, {
      city: city._id,
      totalVisits: city.totalVisits,
      totalOrdersAmount: city.totalOrdersAmount,
      coordinates: city.coordinates,
    }]));

    const heatmapData = Array.from(cityMap.values()).map(c => ({
      ...c,
      totalOrdersAmount: Number(c.totalOrdersAmount.toFixed(2))
    })).sort((a, b) => b.totalVisits - a.totalVisits);

    res.json(heatmapData);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
