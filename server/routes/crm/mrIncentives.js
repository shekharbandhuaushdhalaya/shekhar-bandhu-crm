const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const MedicalRepresentative = require('../../models/MedicalRepresentative');
const MrVisit = require('../../models/MrVisit');
const Doctor = require('../../models/Doctor');
const CommissionRule = require('../../models/CommissionRule');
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
const { respondWithError } = require('../../utils/httpErrors');
const mrIncentivePayoutService = require('../../services/mrIncentivePayoutService');

const incentiveSchemas = {
  commissionPolicy: z.object({}).passthrough(),
  payoutDraft: z.object({
    year: z.coerce.number().int().min(2000).max(2199),
    month: z.coerce.number().int().min(1).max(12),
  }),
  payoutPay: z.object({
    reference: z.string().trim().min(4).max(120),
  }),
  reject: z.object({
    reason: z.string().optional(),
  }).passthrough().default({}),
};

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

// GET /api/mr-incentives/payouts — every payout, newest period first.
router.get('/payouts', authorize('commission:view'), async (req, res) => {
  try {
    const payouts = await mrIncentivePayoutService.listPayouts({
      year: req.query.year, month: req.query.month, status: req.query.status,
    });
    res.json({ payouts });
  } catch (err) { respondWithError(res, err, req, { message: 'Could not list payouts' }); }
});

// POST /api/mr-incentives/payouts/draft — draft one payout per active representative.
router.post('/payouts/draft', authorize('commission:manage'), validate(incentiveSchemas.payoutDraft), async (req, res) => {
  try {
    const actor = policyActor(req);
    if (!actor) return res.status(403).json({ error: 'Authenticated draftsman identity is required' });
    const result = await mrIncentivePayoutService.draftPeriod({
      year: req.body?.year, month: req.body?.month, actor,
    });
    res.status(201).json({
      ...result,
      message: result.drafted.length
        ? `${result.drafted.length} payout(s) drafted; each needs approval by someone else`
        : 'No payout could be drafted for this period',
    });
  } catch (err) { sendInternalError(err, req, res); }
});

// POST /api/mr-incentives/payouts/:id/approve — approve a draft; the accrual posts only
// when LEDGER_MR_INCENTIVE_ENABLED is on.
router.post('/payouts/:id/approve', authorize('commission:approve'), async (req, res) => {
  try {
    const actor = policyActor(req);
    if (!actor) return res.status(403).json({ error: 'Authenticated approver identity is required' });
    const payout = await mrIncentivePayoutService.approvePayout({ payoutId: req.params.id, actor });
    res.json({ payout });
  } catch (err) { sendInternalError(err, req, res); }
});

// POST /api/mr-incentives/payouts/:id/pay — settle an approved payout, quoting the reference.
router.post('/payouts/:id/pay', authorize('commission:approve'), validate(incentiveSchemas.payoutPay), async (req, res) => {
  try {
    const actor = policyActor(req);
    if (!actor) return res.status(403).json({ error: 'Authenticated payer identity is required' });
    const payout = await mrIncentivePayoutService.payPayout({
      payoutId: req.params.id, reference: req.body?.reference, actor,
    });
    res.json({ payout });
  } catch (err) { sendInternalError(err, req, res); }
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
      }).limit(500).lean(),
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


function policyActor(req) {
  const id = req.user?._id || req.user?.id;
  const name = String(req.user?.name || req.user?.email || '').trim();
  if (!id || !/^[a-f0-9]{24}$/i.test(String(id)) || !name) return null;
  return { id, name };
}

function parseCommissionPolicy(body = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const appliesTo = body.appliesTo || 'mr';
  const basis = body.basis || 'net_sales';
  const validFrom = new Date(body.validFrom);
  const validUntil = body.validUntil ? new Date(body.validUntil) : null;
  const percent = Number(body.percent);
  const slabs = Array.isArray(body.slabs) ? body.slabs : [];
  if (!name || name.length > 120 || !['mr', 'salesperson', 'all'].includes(appliesTo) ||
      !['net_sales', 'collections'].includes(basis) ||
      !Number.isFinite(validFrom.getTime()) ||
      (validUntil && (!Number.isFinite(validUntil.getTime()) || validUntil <= validFrom))) return null;
  if (appliesTo !== 'all' && !/^[a-f0-9]{24}$/i.test(String(body.personId || ''))) return null;
  if (slabs.length) {
    let previousMax = -1;
    for (const slab of slabs) {
      const min = Number(slab.min);
      const max = slab.max === null || slab.max === '' || slab.max === undefined ? null : Number(slab.max);
      const rate = Number(slab.percent);
      if (!Number.isFinite(min) || min < 0 || (max !== null && (!Number.isFinite(max) || max <= min)) ||
          !Number.isFinite(rate) || rate < 0 || rate > 100 || min < previousMax) return null;
      previousMax = max === null ? Number.POSITIVE_INFINITY : max;
    }
  } else if (!Number.isFinite(percent) || percent < 0 || percent > 100) return null;
  return {
    name, appliesTo, personId: appliesTo === 'all' ? null : body.personId,
    productId: body.productId || null, customerId: body.customerId || null,
    basis, percent: slabs.length ? 0 : percent, slabs, validFrom, validUntil
  };
}

// Immutable policy versions: creation is a proposal; a different authorised reviewer must approve it.
router.get('/commission-policies', authorize('commission:view'), async (req, res) => {
  try {
    const policies = await CommissionRule.find({}).sort({ createdAt: -1 }).limit(200).lean();
    res.json({ policies });
  } catch (err) { sendInternalError(err, req, res); }
});

router.post('/commission-policies', authorize('commission:manage'), validate(incentiveSchemas.commissionPolicy), async (req, res) => {
  try {
    const actor = policyActor(req);
    const policy = parseCommissionPolicy(req.body);
    if (!actor) return res.status(403).json({ error: 'Authenticated policy creator identity is required' });
    if (!policy) return res.status(400).json({ error: 'Invalid commission policy; check scope, effective dates, basis and percentage/slabs', code: 'INVALID_COMMISSION_POLICY' });
    const created = await CommissionRule.create({
      ...policy, active: false, approvalStatus: 'pending_approval',
      createdByUserId: actor.id, createdByName: actor.name, submittedAt: new Date()
    });
    res.status(201).json({ policy: created, message: 'Policy submitted for independent approval; it is not active or payable yet' });
  } catch (err) { sendInternalError(err, req, res); }
});

router.post('/commission-policies/:id/approve', authorize('commission:approve'), async (req, res) => {
  try {
    const actor = policyActor(req);
    if (!actor) return res.status(403).json({ error: 'Authenticated policy approver identity is required' });
    if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(400).json({ error: 'Invalid policy identifier' });
    const policy = await CommissionRule.findById(req.params.id);
    if (!policy) return res.status(404).json({ error: 'Commission policy not found' });
    if (policy.approvalStatus !== 'pending_approval') return res.status(409).json({ error: 'Only pending commission policies can be approved' });
    if (String(policy.createdByUserId) === String(actor.id)) return res.status(403).json({ error: 'Policy creator cannot approve their own policy', code: 'COMMISSION_POLICY_MAKER_CHECKER_REQUIRED' });
    const proposedStart = new Date(policy.validFrom);
    const proposedEnd = policy.validUntil ? new Date(policy.validUntil) : new Date('9999-12-31T23:59:59.999Z');
    const existing = await CommissionRule.find({
      _id: { $ne: policy._id }, approvalStatus: 'approved', active: true,
      appliesTo: policy.appliesTo, personId: policy.personId || null,
      productId: policy.productId || null, customerId: policy.customerId || null
    }).lean();
    const overlaps = existing.some(item => {
      const start = new Date(item.validFrom);
      const end = item.validUntil ? new Date(item.validUntil) : new Date('9999-12-31T23:59:59.999Z');
      return proposedStart <= end && start <= proposedEnd;
    });
    if (overlaps) return res.status(409).json({ error: 'An approved policy already covers part of this scope and effective period; supersede or end-date it first', code: 'COMMISSION_POLICY_EFFECTIVE_DATE_OVERLAP' });
    const approved = await CommissionRule.findOneAndUpdate(
      { _id: policy._id, approvalStatus: 'pending_approval', createdByUserId: { $ne: actor.id } },
      { $set: { approvalStatus: 'approved', active: true, approvedByUserId: actor.id, approvedByName: actor.name, approvedAt: new Date() } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!approved) return res.status(409).json({ error: 'Commission policy changed while being approved; refresh and retry' });
    res.json({ policy: approved, message: 'Commission policy approved and effective only within its configured dates' });
  } catch (err) { sendInternalError(err, req, res); }
});

router.post('/commission-policies/:id/reject', authorize('commission:approve'), validate(incentiveSchemas.reject), async (req, res) => {
  try {
    const actor = policyActor(req);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (!actor) return res.status(403).json({ error: 'Authenticated policy reviewer identity is required' });
    if (!/^[a-f0-9]{24}$/i.test(req.params.id) || reason.length < 10 || reason.length > 1000) return res.status(400).json({ error: 'A valid policy identifier and substantive rejection reason are required' });
    const rejected = await CommissionRule.findOneAndUpdate(
      { _id: req.params.id, approvalStatus: 'pending_approval', createdByUserId: { $ne: actor.id } },
      { $set: { approvalStatus: 'rejected', active: false, rejectedByUserId: actor.id, rejectedByName: actor.name, rejectedAt: new Date(), rejectionReason: reason } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!rejected) return res.status(409).json({ error: 'Pending policy not found or reviewer is not independent of its creator' });
    res.json({ policy: rejected, message: 'Commission policy rejected and kept inactive' });
  } catch (err) { sendInternalError(err, req, res); }
});


module.exports = router;
