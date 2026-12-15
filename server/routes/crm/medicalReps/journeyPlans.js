const express = require('express');
const MrVisit = require('../../../models/MrVisit');
const { authorize } = require('../../../middleware/authorize');
const idempotency = require('../../../middleware/idempotency');
const logger = require('../../../utils/logger');
const mrSchemas = require('../../../validation/mrSchemas');
const { parsePagination } = require('../../../utils/pagination');
const { requireMrParamScope } = require('../../../middleware/requireMrScope');
const { respondWithError } = require('../../../utils/httpErrors');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { validate } = require('../../../middleware/validate');

const router = express.Router();

// ─── Permanent Journey Plan (PJP) & Performance Scorecard ───

// POST /api/medical-reps/:mrId/journey-plans — Create a PJP for a date
router.post('/:mrId/journey-plans', authorize('mr:visits'), requireMrParamScope(), idempotency, validate(mrSchemas.journeyPlan), async (req, res) => {
  try {
    const PermanentJourneyPlan = require('../../../models/PermanentJourneyPlan');
    const { plannedDate, targetDoctors } = req.body;
    const mrId = req.params.mrId;

    if (!plannedDate || !Array.isArray(targetDoctors)) {
      return res.status(400).json({ error: 'plannedDate and targetDoctors array are required' });
    }

    const d = new Date(plannedDate);
    if (Number.isNaN(d.getTime())) return res.status(400).json({ error: 'plannedDate must be a valid date' });
    const startOfDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000 - 1);

    let pjp = await PermanentJourneyPlan.findOne({ mrId, plannedDate: { $gte: startOfDay, $lte: endOfDay } });
    if (pjp) {
      pjp.targetDoctors = targetDoctors;
      await pjp.save();
    } else {
      pjp = await PermanentJourneyPlan.create({
        mrId,
        plannedDate: d,
        targetDoctors,
        status: 'planned',
        createdBy: req.user ? (req.user.name || 'Admin') : 'Admin'
      });
    }

    res.status(201).json(pjp);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

// GET /api/medical-reps/:mrId/journey-plans?date=YYYY-MM-DD — Fetch PJP for a day
router.get('/:mrId/journey-plans', authorize('mr:view'), requireMrParamScope(), async (req, res) => {
  try {
    const PermanentJourneyPlan = require('../../../models/PermanentJourneyPlan');
    const { date } = req.query;
    const mrId = req.params.mrId;

    const filter = { mrId };
    if (date) {
      const d = new Date(date);
      if (Number.isNaN(d.getTime())) return res.status(400).json({ error: 'date must be a valid date' });
      const startOfDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
      const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000 - 1);
      filter.plannedDate = { $gte: startOfDay, $lte: endOfDay };
    }

    if (date) {
      const pjp = await PermanentJourneyPlan.findOne(filter).sort({ plannedDate: -1 }).lean();
      return res.json(pjp || null);
    }

    // Journey-plan history grows over time. Preserve the legacy array payload,
    // but bound the default response and expose opt-in page metadata.
    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    const pagination = parsePagination(req.query, { defaultLimit: hasPagination ? 25 : 1000, maxLimit: 1000 });
    const [pjps, total] = await Promise.all([
      PermanentJourneyPlan.find(filter)
        .sort({ plannedDate: -1, _id: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      PermanentJourneyPlan.countDocuments(filter)
    ]);
    res.set('X-Total-Count', String(total));
    if (!hasPagination && total > pagination.limit) {
      res.set('X-Results-Truncated', 'true');
      logger.warn(JSON.stringify({
        level: 'warn', event: 'mr_journey_plan_list_ceiling_reached',
        requestId: req.requestId, path: req.path, total, limit: pagination.limit
      }));
    }
    return res.json(hasPagination
      ? { items: pjps, total, page: pagination.page, limit: pagination.limit, totalPages: Math.ceil(total / pagination.limit) }
      : pjps);
  } catch (err) {
    if (err?.code === 'INVALID_PAGINATION') {
      return respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
    }
    sendInternalError(err, req, res);
  }
});

// GET /api/medical-reps/:mrId/scorecard?month=YYYY-MM — MR Performance Scorecard
router.get('/:mrId/scorecard', authorize('mr:view'), requireMrParamScope(), async (req, res) => {
  try {

    if (typeof req.params.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.mrId)) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    const PermanentJourneyPlan = require('../../../models/PermanentJourneyPlan');
    const SampleConversion = require('../../../models/SampleConversion');

    const { month } = req.query; // YYYY-MM
    const mrId = req.params.mrId;
    if (month !== undefined && (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))) {
      return res.status(400).json({ error: 'month must use YYYY-MM format', code: 'INVALID_SCORECARD_MONTH' });
    }

    let startOfMonth, endOfMonth;
    if (month) {
      const [yr, mo] = month.split('-').map(Number);
      startOfMonth = new Date(yr, mo - 1, 1, 0, 0, 0, 0);
      endOfMonth = new Date(yr, mo, 0, 23, 59, 59, 999);
    } else {
      const now = new Date();
      startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    }

    // These four scorecard inputs are independent; fetch them together to avoid
    // serialising the reporting page behind unrelated database round trips.
    const { calculateMrIncentive } = require('../../../services/mrIncentiveService');
    const targetMonth = startOfMonth.getMonth() + 1;
    const targetYear = startOfMonth.getFullYear();
    const incentiveMonthStr = month || `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
    const [pjps, actualVisitsCount, conversions, incCalc] = await Promise.all([
      PermanentJourneyPlan.find({
        mrId,
        plannedDate: { $gte: startOfMonth, $lte: endOfMonth }
      }).lean(),
      MrVisit.countDocuments({
        mrId,
        date: { $gte: startOfMonth, $lte: endOfMonth },
        status: { $ne: 'cancelled' }
      }),
      SampleConversion.find({
        mrId,
        createdAt: { $gte: startOfMonth, $lte: endOfMonth }
      }).lean(),
      calculateMrIncentive(mrId, targetYear, targetMonth)
    ]);

    // 1. PJP Planned Visits & Adherence
    let totalPlannedVisits = 0;
    let totalMatchedVisits = 0;
    pjps.forEach(p => {
      if (p.targetDoctors) {
        totalPlannedVisits += p.targetDoctors.length;
        totalMatchedVisits += p.targetDoctors.filter(t => t.visited).length;
      }
    });

    const adherencePercentage = totalPlannedVisits > 0
      ? Math.round((totalMatchedVisits / totalPlannedVisits) * 100 * 10) / 10
      : 0;

    // 2. Sample-to-Conversion Ratio
    const totalSamplesGiven = conversions.reduce((sum, c) => sum + (c.samplesQtyGiven || 1), 0);
    const convertedCount = conversions.filter(c => c.conversionStatus === 'converted').length;
    const sampleToConversionRatio = totalSamplesGiven > 0
      ? Math.round((convertedCount / totalSamplesGiven) * 100 * 10) / 10
      : 0;

    // 3. Incentive Payout
    const incentivePayout = incCalc.incentivePayoutAmount;

    res.json({
      mrId,
      month: incentiveMonthStr,
      totalPlannedVisits,
      actualVisits: actualVisitsCount,
      matchedPjpVisits: totalMatchedVisits,
      adherencePercentage,
      sampleToConversionRatio,
      totalSamplesGiven,
      convertedCount,
      targetAmount: incCalc.targetAmount,
      actualAchievedAmount: incCalc.actualAchievedAmount,
      achievementPercent: incCalc.achievementPercent,
      incentivePayout,
      commissionStatus: incCalc.commissionStatus || 'policy_not_configured'
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
