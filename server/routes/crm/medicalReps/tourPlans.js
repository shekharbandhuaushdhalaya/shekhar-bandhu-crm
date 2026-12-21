const express = require('express');
const Doctor = require('../../../models/Doctor');
const MedicalRepresentative = require('../../../models/MedicalRepresentative');
const MrTourPlan = require('../../../models/MrTourPlan');
const { authorize } = require('../../../middleware/authorize');
const { calculateTourPlanCompliance } = require('../../../services/medicalRepService');
const { getHaversineDistanceInMeters } = require('../../../services/medicalRepService');
const idempotency = require('../../../middleware/idempotency');
const mrSchemas = require('../../../validation/mrSchemas');
const { requireMrOrganizationScope } = require('../../../middleware/requireMrScope');
const { requireMrParamScope } = require('../../../middleware/requireMrScope');
const { requireMrQueryScope } = require('../../../middleware/requireMrScope');
const { respondWithError } = require('../../../utils/httpErrors');
const schemas = require('../../../validation/schemas');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { sendWhatsAppNotification } = require('../../../utils/whatsappService');
const { validate } = require('../../../middleware/validate');

const router = express.Router();

// ─── Beat Plan / Tour Plan ───

router.get('/:mrId/tour-plans', authorize('mr:view'), requireMrParamScope(), async (req, res) => {
  try {
    if (typeof req.params.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.mrId)) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    if (req.query.month !== undefined && (typeof req.query.month !== 'string' || !/^(0[1-9]|1[0-2])$/.test(req.query.month))) return res.status(400).json({ error: 'Invalid tour-plan month' });
    if (req.query.year !== undefined && (typeof req.query.year !== 'string' || !/^(20\d{2}|21\d{2})$/.test(req.query.year))) return res.status(400).json({ error: 'Invalid tour-plan year' });
    const { month, year } = req.query;
    const filter = { mrId: req.params.mrId };
    if (month) filter.month = { $eq: month };
    if (year) filter.year = { $eq: Number(year) };

    const tourPlans = await MrTourPlan.find(filter)
      .populate('approvedBy', 'name email')
      .sort({ year: -1, month: -1 })
      .lean();
    res.json(tourPlans);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.post('/:mrId/tour-plans', authorize('mr:visits'), requireMrParamScope(), validate(schemas.mrTourPlanSchema), idempotency, async (req, res) => {
  try {
    if (typeof req.params.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.mrId)) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    if (typeof req.body?.month !== 'string' || !/^(0[1-9]|1[0-2])$/.test(req.body.month) || typeof req.body?.year !== 'number' || !Number.isInteger(req.body.year)) return res.status(400).json({ error: 'Invalid tour-plan month or year' });
    const { month, year, entries, status = 'submitted' } = req.body;
    const mrId = req.params.mrId;

    let tourPlan = await MrTourPlan.findOne({ mrId: { $eq: mrId }, month: { $eq: month }, year: { $eq: Number(year) } });
    if (tourPlan) {
      tourPlan.entries = entries || [];
      tourPlan.status = status;
      if (status === 'submitted') {
        tourPlan.approvedBy = null;
        tourPlan.rejectionReason = '';
      }
      await tourPlan.save();
    } else {
      tourPlan = await MrTourPlan.create({
        mrId,
        month,
        year: Number(year),
        entries: entries || [],
        status
      });
    }

    if (req.io) {
      req.io.emit('medrep_updated', { type: 'tour_plan_updated', mrId, id: tourPlan._id });
    }
    res.status(201).json(tourPlan);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

router.put('/tour-plans/:id/status', authorize('mr:edit'), requireMrOrganizationScope(), idempotency, validate(mrSchemas.decision), async (req, res) => {
  try {
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid tour plan identifier' });
    const { status, rejectionReason } = req.body;
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Status must be approved or rejected' });
    }

    if (rejectionReason !== undefined && (typeof rejectionReason !== 'string' || rejectionReason.length > 1000)) {
      return res.status(400).json({ error: 'Invalid tour-plan rejection reason' });
    }
    const tourPlan = await MrTourPlan.findOneAndUpdate(
      { _id: { $eq: req.params.id } },
      { $set: {
        status,
        approvedBy: req.user ? req.user.id : null,
        approvedAt: new Date(),
        rejectionReason: rejectionReason || ''
      } },
      { returnDocument: 'after' }
    ).populate('approvedBy', 'name');

    if (!tourPlan) return res.status(404).json({ error: 'Tour plan not found' });

    // Send WhatsApp Push Notification to MR
    const mr = await MedicalRepresentative.findById(tourPlan.mrId);
    if (mr && mr.phone) {
      const msg = `Your Tour Plan for ${tourPlan.month}/${tourPlan.year} has been ${status.toUpperCase()}.${status === 'rejected' ? ` Reason: ${rejectionReason}` : ''}`;
      sendWhatsAppNotification(mr.phone, msg, { purpose: 'service', partyType: 'User', source: 'tour_plan' });
    }

    if (req.io) {
      req.io.emit('medrep_updated', { type: 'tour_plan_status', id: tourPlan._id });
    }
    res.json(tourPlan);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

// GET /api/medical-reps/tour-plans/compliance — Planned vs Actual Beat Plan Report
router.get('/tour-plans/compliance', authorize('mr:view'), requireMrQueryScope('mrId'), async (req, res) => {
  try {
    const { mrId, month, year } = req.query;
    if (!mrId) return res.status(400).json({ error: 'mrId parameter is required' });
    const report = await calculateTourPlanCompliance(mrId, month, year);
    res.json(report);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/medical-reps/tour-plans/suggest — Suggest doctors for beat/tour plan for a given day
router.get('/tour-plans/suggest', authorize('mr:view'), requireMrQueryScope('mrId'), async (req, res) => {
  try {

    if (req.query.mrId !== undefined && (typeof req.query.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.query.mrId))) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    if (req.query.date !== undefined && (typeof req.query.date !== 'string' || Number.isNaN(Date.parse(req.query.date)))) return res.status(400).json({ error: 'Invalid visit date' });
    if (req.query.lat !== undefined && (typeof req.query.lat !== 'string' || !Number.isFinite(Number(req.query.lat)))) return res.status(400).json({ error: 'Invalid latitude' });
    if (req.query.lng !== undefined && (typeof req.query.lng !== 'string' || !Number.isFinite(Number(req.query.lng)))) return res.status(400).json({ error: 'Invalid longitude' });
    const { mrId, date, lat, lng } = req.query;
    if (!mrId || !date) {
      return res.status(400).json({ error: 'mrId and date query parameters are required' });
    }

    const daysOfWeek = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const targetDay = daysOfWeek[new Date(date).getDay()];

    const doctors = await Doctor.find({ assignedMrId: { $eq: mrId }, preferredVisitDay: { $eq: targetDay } }).lean();

    const reqLat = parseFloat(lat);
    const reqLng = parseFloat(lng);
    const hasCoords = !isNaN(reqLat) && !isNaN(reqLng);

    const suggestions = doctors.map(doc => {
      let distanceKm = null;
      if (hasCoords && doc.latitude && doc.longitude) {
        const distMeters = getHaversineDistanceInMeters(reqLat, reqLng, doc.latitude, doc.longitude);
        if (distMeters !== null) {
          distanceKm = Number((distMeters / 1000).toFixed(2));
        }
      }
      return {
        _id: doc._id,
        name: doc.name,
        clinicName: doc.clinicName || '',
        specialization: doc.specialization || '',
        category: doc.category || '',
        preferredTime: doc.preferredTime || '',
        preferredVisitDay: doc.preferredVisitDay || '',
        address: doc.address || '',
        city: doc.city || '',
        latitude: doc.latitude,
        longitude: doc.longitude,
        distanceKm
      };
    });

    if (hasCoords) {
      suggestions.sort((a, b) => {
        if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
        if (a.distanceKm !== null) return -1;
        if (b.distanceKm !== null) return 1;
        return 0;
      });
    }

    res.json({
      mrId,
      date,
      dayOfWeek: targetDay,
      suggestedCount: suggestions.length,
      doctors: suggestions
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
