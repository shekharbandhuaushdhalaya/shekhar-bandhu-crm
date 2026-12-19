const express = require('express');
const Doctor = require('../../../models/Doctor');
const MrVisit = require('../../../models/MrVisit');
const { authorize } = require('../../../middleware/authorize');
const { consumeSamplesFromMr } = require('../../../services/mrSampleInventoryService');
const { escapeRegex } = require('../../../utils/escapeRegex');
const { getHaversineDistanceInMeters } = require('../../../services/medicalRepService');
const idempotency = require('../../../middleware/idempotency');
const logger = require('../../../utils/logger');
const mongoose = require('mongoose');
const mrSchemas = require('../../../validation/mrSchemas');
const { recordMrSampleIssuances } = require('../../../services/mrSampleInventoryService');
const { requireMrParamScope } = require('../../../middleware/requireMrScope');
const { requireMrRecordScope } = require('../../../middleware/requireMrScope');
const { reserveDoctorMonthlySampleQuota } = require('../../../services/mrSampleInventoryService');
const { respondWithError } = require('../../../utils/httpErrors');
const { safeEscapeRegex } = require('../../../utils/whatsappService');
const { safeMessage } = require('../../../utils/httpErrors');
const schemas = require('../../../validation/schemas');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { validate } = require('../../../middleware/validate');
const { withTransaction } = require('../../../utils/withTransaction');

const router = express.Router();

// ─── Doctor Visits ───

router.get('/:mrId/visits', authorize('mr:view'), requireMrParamScope(), async (req, res) => {
  try {
    const { from, to, page, limit } = req.query;
    const filter = { mrId: req.params.mrId };
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = new Date(from);
      if (to) filter.date.$lte = new Date(to);
    }
    const hasPagination = page !== undefined;
    const pageNum = Math.max(1, Number.parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 25));
    const legacyLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 100));
    // The window sits on the find itself, so no path can read the whole collection.
    let query = MrVisit.find(filter).sort({ date: -1, 'checkIn.time': -1, _id: -1 }).limit(hasPagination ? limitNum : legacyLimit);
    query = query.populate('sampleDetails.productId', 'name sku');
    if (hasPagination) query = query.skip((pageNum - 1) * limitNum).limit(limitNum);
    const items = await query.lean();
    if (!hasPagination) return res.json(items);
    const total = await MrVisit.countDocuments(filter);
    res.json({ items, total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.post('/:mrId/visits', authorize('mr:visits'), requireMrParamScope(), validate(schemas.mrVisitSchema), idempotency, async (req, res) => {
  try {

    if (req.body?.doctorId !== undefined && (typeof req.body.doctorId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.body.doctorId))) return res.status(400).json({ error: 'Invalid doctor identifier' });
    if (req.body?.doctorName !== undefined && (typeof req.body.doctorName !== 'string' || req.body.doctorName.length > 120)) return res.status(400).json({ error: 'Invalid doctor name' });
    if (req.body?.sampleDetails !== undefined && (!Array.isArray(req.body.sampleDetails) || req.body.sampleDetails.some(sample => !sample || typeof sample.productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(sample.productId)))) return res.status(400).json({ error: 'Invalid sample product identifiers' });
    if (typeof req.params.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.mrId)) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    const data = { ...req.body, mrId: req.params.mrId };
    if (!data.date) data.date = new Date();

    // Auto-find or auto-create Doctor record
    let doctorObj = null;
    if (data.doctorId) {
      doctorObj = await Doctor.findOne({ _id: { $eq: data.doctorId } });
    }
    if (!doctorObj && data.doctorName) {
      const escaped = safeEscapeRegex(data.doctorName.trim());
      doctorObj = await Doctor.findOne({ name: { $regex: new RegExp(escaped, 'i') } });
      if (!doctorObj) {
        doctorObj = await Doctor.create({
          name: data.doctorName.trim(),
          clinicName: data.clinicName || '',
          specialization: data.specialization || '',
          city: data.city || '',
          latitude: data.latitude,
          longitude: data.longitude
        });
      }
      data.doctorId = doctorObj._id;
    } else if (doctorObj) {
      data.doctorId = doctorObj._id;
      if (!data.doctorName) data.doctorName = doctorObj.name;
    }

    if (Number.isFinite(data.latitude) && Number.isFinite(data.longitude) && doctorObj) {
      if (Number.isFinite(doctorObj.latitude) && Number.isFinite(doctorObj.longitude)) {
        const dist = getHaversineDistanceInMeters(data.latitude, data.longitude, doctorObj.latitude, doctorObj.longitude);
        if (dist !== null && dist <= 200) {
          data.doctorVerified = true;
          data.doctorVerifiedAt = new Date();
        }
      }
    }

    // Reserve the doctor's monthly allowance atomically in the same transaction
    // as field-bag consumption and visit creation. A read-then-write visit scan
    // allowed concurrent requests to exceed the quota.
    let monthlyQuota = null;
    let requestedQty = 0;
    const visitDate = new Date(data.date || Date.now());
    if (data.sampleDetails && data.sampleDetails.length > 0) {
      requestedQty = data.sampleDetails.reduce((sum, sample) => sum + (Number(sample.qty) || 0), 0);
      if (requestedQty > 0) {
        if (!doctorObj?._id) return res.status(400).json({ error: 'A valid doctor record is required for sample quota enforcement' });
        if (doctorObj.monthlySampleQuota === null || doctorObj.monthlySampleQuota === undefined ||
            !Number.isInteger(Number(doctorObj.monthlySampleQuota)) || Number(doctorObj.monthlySampleQuota) < 0) {
          return res.status(409).json({
            error: 'An administrator must configure an approved whole-unit monthly sample quota for this doctor before sample handover.',
            code: 'SAMPLE_QUOTA_POLICY_REQUIRED'
          });
        }
        monthlyQuota = Number(doctorObj.monthlySampleQuota);
      }
    }

    // Visit creation and sample consumption are one transaction. Samples have already
    // left warehouse inventory when they were allocated to the MR field bag; a doctor
    // visit consumes only that field bag and must never touch Product/warehouse stock again.
    let visit;
    try {
      visit = await withTransaction(async session => {
        let consumedAllocations = [];
        if (requestedQty > 0) {
          await reserveDoctorMonthlySampleQuota({
            doctorId: String(doctorObj._id),
            doctorName: data.doctorName,
            visitDate,
            requestedQty,
            monthlyQuota,
            session
          });
          const consumed = await consumeSamplesFromMr({ mrId: req.params.mrId, sampleDetails: data.sampleDetails, session });
          consumedAllocations = consumed.allocations;
          const requestedDetails = data.sampleDetails;
          data.sampleDetails = consumed.allocations.map(allocation => {
            const source = requestedDetails.find(item => String(item.productId) === allocation.productId);
            return { ...allocation, name: source?.name || source?.productName || '' };
          });
        }
        const [created] = await MrVisit.create([data], { session });
        if (consumedAllocations.length) {
          await recordMrSampleIssuances({
            mrId: req.params.mrId,
            doctorId: String(doctorObj._id),
            visitId: String(created._id),
            date: visitDate,
            allocations: consumedAllocations,
            session
          });
        }
        return created;
      });
    } catch (err) {
      if (err.code === 'SAMPLE_MONTHLY_QUOTA_EXCEEDED' && doctorObj?._id) {
        const latestDoctor = await Doctor.findById(doctorObj._id).lean();
        const periodKey = `y${visitDate.getFullYear()}${String(visitDate.getMonth() + 1).padStart(2, '0')}`;
        const usage = latestDoctor?.sampleQuotaUsage;
        const alreadyGivenQty = Number(usage?.get?.(periodKey) ?? usage?.[periodKey] ?? 0);
        return res.status(400).json({
          error: `Sample monthly quota exceeded for doctor "${data.doctorName}". Monthly limit: ${monthlyQuota} units, Already issued this month: ${alreadyGivenQty} units, Requested: ${requestedQty} units.`,
          code: err.code,
          monthlyQuota,
          alreadyGivenQty,
          requestedQty
        });
      }
      throw err;
    }

    // Check & update Permanent Journey Plan (PJP) adherence if plan exists for MR + date
    try {
      const PermanentJourneyPlan = require('../../../models/PermanentJourneyPlan');
      const visitDate = new Date(data.date || Date.now());
      const startOfDay = new Date(Date.UTC(visitDate.getUTCFullYear(), visitDate.getUTCMonth(), visitDate.getUTCDate()));
      const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000 - 1);

      const pjp = await PermanentJourneyPlan.findOne({
        mrId: req.params.mrId,
        plannedDate: { $gte: startOfDay, $lte: endOfDay }
      });

      if (pjp && pjp.targetDoctors && pjp.targetDoctors.length > 0) {
        let matched = false;
        const vDoctorName = (data.doctorName || '').trim().toLowerCase();
        const vDoctorId = data.doctorId ? data.doctorId.toString() : null;

        for (const target of pjp.targetDoctors) {
          const tName = (target.doctorName || '').trim().toLowerCase();
          const tId = target.doctorId ? target.doctorId.toString() : null;

          if ((vDoctorId && tId === vDoctorId) || (vDoctorName && tName === vDoctorName)) {
            target.visited = true;
            target.visitedAt = new Date();
            matched = true;
          }
        }

        if (matched) {
          const visitedCount = pjp.targetDoctors.filter(t => t.visited).length;
          const totalPlanned = pjp.targetDoctors.length;
          pjp.adherencePercentage = Math.round((visitedCount / totalPlanned) * 100 * 10) / 10;
          if (pjp.adherencePercentage >= 100) {
            pjp.status = 'completed';
          } else if (pjp.adherencePercentage > 0) {
            pjp.status = 'partially_completed';
          }
          await pjp.save();
        }
      }
    } catch (error) {
      // Non-blocking: the visit is already saved, but a silent failure here
      // means adherence silently drifts away from the recorded visits.
      logger.warn('[medicalReps] PJP adherence update failed', { mrId: req.params.mrId, error: safeMessage(error, 'Unable to complete the sample operation') });
    }

    if (req.io) {
      req.io.emit('medrep_updated', { type: 'visit_created', mrId: req.params.mrId, visitId: visit._id });
    }
    res.status(201).json(visit);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

router.put('/visits/:visitId', authorize('mr:visits'), requireMrRecordScope(MrVisit, 'visitId', 'Visit'), validate(schemas.mrVisitSchema.partial()), idempotency, async (req, res) => {
  try {
    if (typeof req.params.visitId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.visitId)) return res.status(400).json({ error: 'Invalid visit identifier' });
    // A partial schema re-materialises defaults, so only keys the caller supplied may be applied.
    const parsedUpdate = schemas.mrVisitSchema.partial().safeParse(req.body);
    if (!parsedUpdate.success) return res.status(400).json({ error: 'Invalid visit update' });
    const suppliedKeys = new Set(Object.keys(req.body || {}));
    const updateData = Object.fromEntries(Object.entries(parsedUpdate.data).filter(([key]) => suppliedKeys.has(key)));
    const visit = await MrVisit.findById(new mongoose.Types.ObjectId(req.params.visitId));
    if (!visit) return res.status(404).json({ error: 'Visit not found' });
    if (Object.prototype.hasOwnProperty.call(updateData, 'sampleDetails')) {
      const normalizeSamples = rows => (rows || []).map(row => ({
        productId: String(row.productId || ''),
        batchNo: String(row.batchNo || ''),
        qty: Number(row.qty || 0)
      })).sort((a, b) => a.productId.localeCompare(b.productId) || a.batchNo.localeCompare(b.batchNo));
      if (JSON.stringify(normalizeSamples(visit.sampleDetails)) !== JSON.stringify(normalizeSamples(updateData.sampleDetails))) {
        return res.status(409).json({
          error: 'Sample handovers are immutable after visit posting; record a controlled sample return or adjustment instead.',
          code: 'SAMPLE_LEDGER_ADJUSTMENT_REQUIRED'
        });
      }
    }
    Object.assign(visit, updateData);
    await visit.save();
    if (!visit) return res.status(404).json({ error: 'Visit not found' });
    if (req.io) {
      req.io.emit('medrep_updated', { type: 'visit_updated', visitId: visit._id });
    }
    res.json(visit);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

router.delete('/visits/:visitId', authorize('mr:delete'), requireMrRecordScope(MrVisit, 'visitId', 'Visit'), idempotency, validate(mrSchemas.reasonOnly), async (req, res) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (reason.length < 10) return res.status(400).json({ error: 'A cancellation reason of at least 10 characters is required', code: 'VISIT_CANCELLATION_REASON_REQUIRED' });
    const actorId = req.user?.id || req.user?._id;
    if (!actorId) return res.status(403).json({ error: 'Authenticated cancellation identity is required' });
    const visit = await withTransaction(async session => {
      const currentVisit = await MrVisit.findById(req.params.visitId).session(session);
      if (!currentVisit) return null;
      if (currentVisit.status === 'cancelled') {
        const error = new Error('Visit is already cancelled');
        error.code = 'VISIT_ALREADY_CANCELLED';
        error.status = 409;
        throw error;
      }
      const issuedQty = (currentVisit.sampleDetails || []).reduce((sum, item) => sum + Math.max(0, Number(item.qty || 0)), 0);
      if (issuedQty > 0) {
        const error = new Error('This visit has recorded sample handovers. Reconcile or return the samples before cancelling the visit.');
        error.code = 'SAMPLE_RETURN_REQUIRED';
        error.status = 409;
        throw error;
      }

      currentVisit.status = 'cancelled';
      currentVisit.cancelledAt = new Date();
      currentVisit.cancelledBy = actorId;
      currentVisit.cancellationReason = reason;
      await currentVisit.save({ session });

      // Reverse the PJP check-off only when no other non-cancelled visit on
      // this MR/day still satisfies the same doctor target.
      const PermanentJourneyPlan = require('../../../models/PermanentJourneyPlan');
      const visitDate = new Date(currentVisit.date);
      const startOfDay = new Date(visitDate); startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(visitDate); endOfDay.setHours(23, 59, 59, 999);
      const pjp = await PermanentJourneyPlan.findOne({
        mrId: currentVisit.mrId,
        plannedDate: { $gte: startOfDay, $lte: endOfDay }
      }).session(session);
      if (pjp?.targetDoctors?.length) {
        const doctorName = String(currentVisit.doctorName || '').trim().toLowerCase();
        const doctorId = currentVisit.doctorId ? String(currentVisit.doctorId) : null;
        const otherVisit = await MrVisit.exists({
          _id: { $ne: currentVisit._id },
          mrId: currentVisit.mrId,
          date: { $gte: startOfDay, $lte: endOfDay },
          status: { $ne: 'cancelled' },
          $or: [
            ...(doctorId ? [{ doctorId: { $eq: currentVisit.doctorId } }] : []),
            ...(doctorName ? [{ doctorName: { $regex: new RegExp('^' + escapeRegex(String(currentVisit.doctorName).trim()) + '$', 'i') } }] : [])
          ]
        }).session(session);
        if (!otherVisit) {
          pjp.targetDoctors.forEach(target => {
            const sameId = doctorId && target.doctorId && String(target.doctorId) === doctorId;
            const sameName = doctorName && String(target.doctorName || '').trim().toLowerCase() === doctorName;
            if (sameId || sameName) {
              target.visited = false;
              target.visitedAt = null;
            }
          });
          const visitedCount = pjp.targetDoctors.filter(target => target.visited).length;
          pjp.adherencePercentage = Number(((visitedCount / pjp.targetDoctors.length) * 100).toFixed(1));
          if (pjp.adherencePercentage >= 100) pjp.status = 'completed';
          else if (pjp.adherencePercentage > 0) pjp.status = 'partially_completed';
          else {
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            pjp.status = startOfDay < today ? 'missed' : 'planned';
          }
          await pjp.save({ session });
        }
      }
      return currentVisit;
    });
    if (!visit) return res.status(404).json({ error: 'Visit not found' });
    if (req.io) req.io.emit('medrep_updated', { type: 'visit_cancelled', visitId: visit._id });
    res.json({ message: 'Visit cancelled; audit history retained', visit });
  } catch (err) {
    if (['VISIT_ALREADY_CANCELLED', 'SAMPLE_RETURN_REQUIRED'].includes(err.code)) {
      return respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
    }
    sendInternalError(err, req, res);
  }
});

module.exports = router;
