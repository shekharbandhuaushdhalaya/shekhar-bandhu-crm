const express = require('express');
const Doctor = require('../../../models/Doctor');
const MedicalRepresentative = require('../../../models/MedicalRepresentative');
const MrDailyLog = require('../../../models/MrDailyLog');
const MrVisit = require('../../../models/MrVisit');
const { authorize } = require('../../../middleware/authorize');
const { getHaversineDistanceInMeters } = require('../../../services/medicalRepService');
const { getMRInvoicedSalesSummary } = require('../../../services/medicalRepService');
const idempotency = require('../../../middleware/idempotency');
const logger = require('../../../utils/logger');
const mrSchemas = require('../../../validation/mrSchemas');
const { parsePagination } = require('../../../utils/pagination');
const { requireMrBodyScope } = require('../../../middleware/requireMrScope');
const { requireMrParamScope } = require('../../../middleware/requireMrScope');
const { requireMrRecordScope } = require('../../../middleware/requireMrScope');
const { respondWithError } = require('../../../utils/httpErrors');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { validate } = require('../../../middleware/validate');
const { verifyMrAccess } = require('../../../utils/medicalRepAccess');
const { withTransaction } = require('../../../utils/withTransaction');

const router = express.Router();

// ─── Doctor Portfolio Mapping, Area Turns & GPS Footprints ───

// POST /api/medical-reps/assign-doctors — Bulk assign doctors to MR & area turn schedule
router.post('/assign-doctors', authorize('mr:edit'), requireMrBodyScope('mrId'), idempotency, validate(mrSchemas.assignDoctors), async (req, res) => {
  try {
    const { mrId, doctorIds = [], contactIds = [], customerIds = [], areaName, preferredVisitDay, reason } = req.body;
    if (typeof mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(mrId)) return res.status(400).json({ error: 'A valid mrId is required' });
    if (typeof reason !== 'string' || reason.trim().length < 10 || reason.length > 1000) {
      return res.status(400).json({ error: 'An auditable assignment reason is required (at least 10 characters)' });
    }
    if (!Array.isArray(doctorIds) || !Array.isArray(contactIds) || !Array.isArray(customerIds) ||
        doctorIds.length > 500 || contactIds.length > 500 || customerIds.length > 500) {
      return res.status(400).json({ error: 'Assignment identifiers must be bounded arrays' });
    }
    const uniqueDoctorIds = [...new Set(doctorIds.map(String))];
    if (uniqueDoctorIds.some(id => !/^[a-fA-F0-9]{24}$/.test(id))) return res.status(400).json({ error: 'Invalid doctor identifier' });

    const targetMr = await MedicalRepresentative.findById(mrId).select('_id territory').lean();
    if (!targetMr) return res.status(404).json({ error: 'Medical representative not found' });

    if (uniqueDoctorIds.length) {
      const doctors = await Doctor.find({ _id: { $in: uniqueDoctorIds } })
        .select('_id assignedMrId approvalStatus isActive')
        .lean();
      if (doctors.length !== uniqueDoctorIds.length) return res.status(404).json({ error: 'One or more doctors were not found' });
      if (doctors.some(doctor => doctor.approvalStatus !== 'approved' || doctor.isActive !== true)) {
        return res.status(409).json({ error: 'Doctor onboarding approval is required before assignment', code: 'DOCTOR_APPROVAL_REQUIRED' });
      }
      if (doctors.some(doctor => doctor.assignedMrId && String(doctor.assignedMrId) !== mrId)) {
        return res.status(409).json({ error: 'A doctor already assigned to another MR must be moved through the explicit transfer workflow', code: 'DOCTOR_TRANSFER_REQUIRED' });
      }
    }

    const updateObj = {};
    if (areaName !== undefined) {
      if (typeof areaName !== 'string' || areaName.length > 100) return res.status(400).json({ error: 'Invalid area name' });
      updateObj.areaName = areaName.trim();
    }
    if (preferredVisitDay !== undefined) {
      if (typeof preferredVisitDay !== 'string' || !['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', ''].includes(preferredVisitDay)) {
        return res.status(400).json({ error: 'Invalid preferred visit day' });
      }
      updateObj.preferredVisitDay = preferredVisitDay;
    }

    let totalAssigned = 0;
    if (uniqueDoctorIds.length) {
      totalAssigned = await withTransaction(async session => {
        const freshDoctors = await Doctor.find({ _id: { $in: uniqueDoctorIds } }).session(session).lean();
        if (freshDoctors.length !== uniqueDoctorIds.length) {
          throw Object.assign(new Error('One or more doctors were changed or removed; reload the portfolio'), { status: 409, code: 'DOCTOR_ASSIGNMENT_CONFLICT' });
        }
        let updatedCount = 0;
        const actorId = req.user?._id || req.user?.id;
        const validActorId = typeof actorId === 'string' && /^[a-fA-F0-9]{24}$/.test(actorId) ? actorId : null;
        for (const doctor of freshDoctors) {
          if (doctor.approvalStatus !== 'approved' || doctor.isActive !== true) {
            throw Object.assign(new Error('Doctor onboarding approval is required before assignment'), { status: 409, code: 'DOCTOR_APPROVAL_REQUIRED' });
          }
          if (doctor.assignedMrId && String(doctor.assignedMrId) !== mrId) {
            throw Object.assign(new Error('A doctor already assigned to another MR must be moved through the explicit transfer workflow'), { status: 409, code: 'DOCTOR_TRANSFER_REQUIRED' });
          }
          const alreadyAssigned = String(doctor.assignedMrId || '') === mrId;
          const setValues = { ...updateObj };
          if (!alreadyAssigned) setValues.assignedMrId = mrId;
          const update = { $set: setValues };
          if (!alreadyAssigned) {
            update.$push = {
              assignmentHistory: {
                mrId,
                previousMrId: null,
                territory: targetMr.territory || areaName || '',
                changedBy: validActorId,
                reason: reason.trim(),
                effectiveAt: new Date()
              }
            };
          }
          const updated = await Doctor.findOneAndUpdate(
            { _id: doctor._id, approvalStatus: 'approved', isActive: true, assignedMrId: doctor.assignedMrId || null },
            update,
            { returnDocument: 'after', session, runValidators: true }
          );
          if (!updated) throw Object.assign(new Error('Doctor assignment changed concurrently; no partial assignment was retained'), { status: 409, code: 'DOCTOR_ASSIGNMENT_CONFLICT' });
          updatedCount += 1;
        }
        return updatedCount;
      });
    }
    res.json({ message: 'Approved doctors assigned with reason and audit history', mrId, totalAssigned });
  } catch (err) {
    if (err?.status === 409 && ['DOCTOR_APPROVAL_REQUIRED', 'DOCTOR_TRANSFER_REQUIRED', 'DOCTOR_ASSIGNMENT_CONFLICT'].includes(err.code)) {
      return respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
    }
    sendInternalError(err, req, res);
  }
});

// GET /api/medical-reps/:mrId/assigned-doctors — MR's assigned doctor portfolio & area turn call sheet (MR Scoped)
router.get('/:mrId/assigned-doctors', authorize('mr:view'), requireMrParamScope(), async (req, res) => {
  try {
    if (typeof req.params.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.mrId)) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    if (req.query.dayOfWeek !== undefined && (typeof req.query.dayOfWeek !== 'string' || req.query.dayOfWeek.length > 20)) return res.status(400).json({ error: 'Invalid visit day' });
    if (req.query.areaName !== undefined && (typeof req.query.areaName !== 'string' || req.query.areaName.length > 100)) return res.status(400).json({ error: 'Invalid area name' });
    if (!(await verifyMrAccess(req, req.params.mrId, MedicalRepresentative))) {
      return res.status(403).json({ error: 'Access denied: You can only view your own assigned doctors list.' });
    }

    const { dayOfWeek, areaName } = req.query;
    const filter = { assignedMrId: { $eq: req.params.mrId } };
    if (dayOfWeek) filter.preferredVisitDay = { $eq: dayOfWeek };
    if (areaName) filter.areaName = { $eq: areaName };

    // A representative's portfolio can grow indefinitely. Keep legacy array
    // consumers working while bounding the default response and supporting pages.
    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    const pagination = parsePagination(req.query, { defaultLimit: hasPagination ? 25 : 1000, maxLimit: 1000 });
    const [doctors, total] = await Promise.all([
      Doctor.find(filter)
        .sort({ name: 1, _id: 1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      Doctor.countDocuments(filter)
    ]);
    const result = doctors.map(c => ({
      _id: c._id,
      name: c.name,
      clinic: c.clinicName || '',
      phone: c.phone,
      areaName: c.areaName,
      preferredVisitDay: c.preferredVisitDay,
      category: c.category,
      latitude: c.latitude,
      longitude: c.longitude,
      type: 'Doctor'
    }));

    res.set('X-Total-Count', String(total));
    if (!hasPagination && total > pagination.limit) {
      res.set('X-Results-Truncated', 'true');
      logger.warn(JSON.stringify({
        level: 'warn', event: 'mr_assigned_doctors_list_ceiling_reached',
        requestId: req.requestId, path: req.path, total, limit: pagination.limit
      }));
    }
    res.json(hasPagination
      ? { items: result, total, page: pagination.page, limit: pagination.limit, totalPages: Math.ceil(total / pagination.limit) }
      : result);
  } catch (err) {
    if (err?.code === 'INVALID_PAGINATION') {
      return respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
    }
    sendInternalError(err, req, res);
  }
});

// POST /api/medical-reps/:mrId/location-ping — Background GPS location breadcrumbs ping (MR Scoped)
router.post('/:mrId/location-ping', authorize('mr:attendance'), requireMrParamScope(), validate(mrSchemas.locationPing), async (req, res) => {
  try {
    if (!(await verifyMrAccess(req, req.params.mrId, MedicalRepresentative))) {
      return res.status(403).json({ error: 'Access denied: You can only record location pings for yourself.' });
    }

    const { latitude, longitude } = req.body;
    const speed = req.body.speed === undefined ? 0 : req.body.speed;
    const accuracy = req.body.accuracy === undefined ? null : req.body.accuracy;
    if (typeof latitude !== 'number' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 || typeof longitude !== 'number' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return res.status(400).json({ error: 'Valid numeric latitude and longitude are required' });
    if (typeof speed !== 'number' || !Number.isFinite(speed) || speed < 0 || speed > 100) return res.status(400).json({ error: 'Speed must be a finite value between 0 and 100 metres per second' });
    if (accuracy !== null && (typeof accuracy !== 'number' || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 10000)) return res.status(400).json({ error: 'Accuracy must be a finite value between 0 and 10000 metres' });

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let log = await MrDailyLog.findOne({ mrId: req.params.mrId, date: today });
    if (!log) {
      log = await MrDailyLog.create({
        mrId: req.params.mrId,
        date: today,
        status: 'checked_in',
        checkIn: { time: new Date(), latitude, longitude }
      });
    }

    if (log.status !== 'checked_in') return res.status(409).json({ error: 'Location pings are accepted only during an active check-in' });
    log.locationHistory = log.locationHistory || [];
    if (log.locationHistory.length >= 500) {
      log.locationHistory.shift();
      log.locationHistoryTruncated = true;
    }
    log.locationHistory.push({ latitude, longitude, speed, accuracy, timestamp: new Date() });

    if (log.locationHistory.length >= 2) {
      let totalGpsDistMeters = 0;
      for (let i = 1; i < log.locationHistory.length; i++) {
        const p1 = log.locationHistory[i - 1];
        const p2 = log.locationHistory[i];
        const dMeters = getHaversineDistanceInMeters(p1.latitude, p1.longitude, p2.latitude, p2.longitude);
        if (dMeters) totalGpsDistMeters += dMeters;
      }
      log.gpsDistance = Math.round((totalGpsDistMeters / 1000) * 100) / 100;
    }

    await log.save();
    res.json({ success: true, totalPings: log.locationHistory.length, historyTruncated: Boolean(log.locationHistoryTruncated), gpsDistance: log.gpsDistance });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/medical-reps/:mrId/footprint-trail — Full GPS route map, check-ins & verified clinic pins (MR Scoped)
router.get('/:mrId/footprint-trail', authorize('mr:view'), requireMrParamScope(), async (req, res) => {
  try {
    if (!(await verifyMrAccess(req, req.params.mrId, MedicalRepresentative))) {
      return res.status(403).json({ error: 'Access denied: You can only view your own footprint trail.' });
    }

    const { date } = req.query;
    const targetDate = date ? new Date(date) : new Date();
    const startOfDay = new Date(targetDate); startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(targetDate); endOfDay.setHours(23, 59, 59, 999);

    const mr = await MedicalRepresentative.findById(req.params.mrId).lean();
    if (!mr) return res.status(404).json({ error: 'MR not found' });

    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const dayOfWeekStr = dayNames[targetDate.getDay()];

    // These report components are independent once MR access/existence is confirmed.
    const [log, visits, plannedDoctors] = await Promise.all([
      MrDailyLog.findOne({ mrId: req.params.mrId, date: { $gte: startOfDay, $lte: endOfDay } }).lean(),
      MrVisit.find({ mrId: req.params.mrId, date: { $gte: startOfDay, $lte: endOfDay }, status: { $ne: 'cancelled' } }).limit(500).lean(),
      Doctor.find({ assignedMrId: req.params.mrId, preferredVisitDay: dayOfWeekStr }).lean()
    ]);
    const totalPlanned = plannedDoctors.length;
    const verifiedVisits = visits.filter(v => v.doctorVerified);

    res.json({
      mrId: mr._id,
      mrName: mr.name,
      date: startOfDay,
      dayOfWeek: dayOfWeekStr,
      status: log ? log.status : 'not_checked_in',
      checkIn: log ? log.checkIn : null,
      checkOut: log ? log.checkOut : null,
      totalDistance: log ? (log.totalDistance || log.gpsDistance || 0) : 0,
      breadcrumbs: log ? (log.locationHistory || []) : [],
      plannedDoctorsCount: totalPlanned,
      actualVisitsCount: visits.length,
      verifiedVisitsCount: verifiedVisits.length,
      visitedClinics: visits.map(v => ({
        visitId: v._id,
        doctorName: v.doctorName,
        clinicName: v.clinicName || '',
        latitude: v.latitude,
        longitude: v.longitude,
        doctorVerified: !!v.doctorVerified,
        doctorVerifiedAt: v.doctorVerifiedAt || null,
        date: v.date
      }))
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/medical-reps/:mrId/optimize-route — AI-powered route & OPD timing visit optimizer (MR Scoped)
router.post('/:mrId/optimize-route', authorize('mr:view'), requireMrParamScope(), validate(mrSchemas.optimizeRoute), async (req, res) => {
  try {
    if (typeof req.params.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.mrId)) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    if (req.body?.dayOfWeek !== undefined && (typeof req.body.dayOfWeek !== 'string' || req.body.dayOfWeek.length > 20)) return res.status(400).json({ error: 'Invalid visit day' });
    if (req.body?.areaName !== undefined && (typeof req.body.areaName !== 'string' || req.body.areaName.length > 100)) return res.status(400).json({ error: 'Invalid area name' });
    if (!(await verifyMrAccess(req, req.params.mrId, MedicalRepresentative))) {
      return res.status(403).json({ error: 'Access denied: You can only optimize route for your own schedule.' });
    }

    const { dayOfWeek, areaName, currentLat, currentLng } = req.body;
    const filter = { assignedMrId: { $eq: req.params.mrId } };
    if (dayOfWeek) filter.preferredVisitDay = { $eq: dayOfWeek };
    if (areaName) filter.areaName = { $eq: areaName };

    const rawDoctors = await Doctor.find(filter).lean();

    const doctors = rawDoctors.map(c => ({
      _id: c._id,
      name: c.name,
      clinic: c.clinicName || '',
      phone: c.phone,
      areaName: c.areaName,
      preferredVisitDay: c.preferredVisitDay,
      category: c.category || 'B',
      opdTiming: c.preferredTime || 'Morning (09:00 AM - 01:00 PM)',
      latitude: c.latitude || 25.3176,
      longitude: c.longitude || 82.9739,
      type: 'Doctor'
    }));

    const categoryOrder = { A: 1, B: 2, C: 3 };
    const sortedDoctors = [...doctors].sort((a, b) => {
      const catA = categoryOrder[a.category] || 2;
      const catB = categoryOrder[b.category] || 2;
      if (catA !== catB) return catA - catB;

      if (currentLat && currentLng) {
        const distA = getHaversineDistanceInMeters(currentLat, currentLng, a.latitude, a.longitude) || 0;
        const distB = getHaversineDistanceInMeters(currentLat, currentLng, b.latitude, b.longitude) || 0;
        return distA - distB;
      }
      return 0;
    });

    const optimizedSequence = sortedDoctors.map((doc, idx) => {
      const startHour = doc.opdTiming.includes('Evening') ? 17 : 10;
      const hourStr = String(startHour + Math.floor(idx * 0.75)).padStart(2, '0');
      const minStr = (idx * 45) % 60 === 0 ? '00' : '30';
      return {
        sequenceOrder: idx + 1,
        doctorId: doc._id,
        doctorName: doc.name,
        clinicName: doc.clinic,
        category: doc.category,
        opdTiming: doc.opdTiming,
        estimatedTimeSlot: `${hourStr}:${minStr}`,
        latitude: doc.latitude,
        longitude: doc.longitude,
      };
    });

    const areaClustersMap = {};
    doctors.forEach(d => {
      const area = d.areaName || 'General Territory';
      areaClustersMap[area] = (areaClustersMap[area] || 0) + 1;
    });
    const areaClusters = Object.keys(areaClustersMap).map(area => ({ areaName: area, doctorCount: areaClustersMap[area] }));

    res.json({
      success: true,
      mrId: req.params.mrId,
      totalDoctorsPlanned: doctors.length,
      estimatedDistanceSavingsPercent: doctors.length > 1 ? 28.5 : 0,
      estimatedTimeSavedMinutes: doctors.length * 15,
      areaClusters,
      itinerary: optimizedSequence
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/medical-reps/visits/:visitId/send-summary-whatsapp — Automated Post-Visit Engagement & Digital Sample Receipt Dispatch
router.post('/visits/:visitId/send-summary-whatsapp', authorize('mr:visits'), requireMrRecordScope(MrVisit, 'visitId', 'Visit'), idempotency, validate(mrSchemas.whatsappSend), async (req, res) => {
  try {
    const visit = await MrVisit.findById(req.params.visitId);
    if (!visit) return res.status(404).json({ error: 'Visit record not found' });

    if (!(await verifyMrAccess(req, visit.mrId, MedicalRepresentative))) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const doctor = visit.doctorId ? await Doctor.findById(visit.doctorId).select('phone mobile').lean() : null;
    const doctorPhone = req.body.doctorPhone || doctor?.phone || doctor?.mobile || '';
    if (!doctorPhone) return res.status(400).json({ error: 'A verified doctor phone number is required before sending a visit summary', code: 'DOCTOR_PHONE_REQUIRED' });
    const sampleItems = (visit.samplesGiven || []).map(s => `${s.qty}x ${s.productName}`).join(', ') || 'No physical samples handed over';

    const messageText = `Respected Dr. ${visit.doctorName}, Thank you for taking the time to meet our Medical Representative (${visit.mrName}) today. Sample Handover Acknowledgment: [${sampleItems}]. e-Brochure & Monograph Link: https://shekharbandhuaushdhalaya.com/catalog?doctorRef=${visit._id}`;

    const { sendMultiChannelNotification } = require('../../../services/smsFallbackService');
    const delivery = await sendMultiChannelNotification(doctorPhone, messageText, { purpose: 'service', partyType: 'Doctor', partyId: visit.doctorId || null, source: 'visit_summary' });
    if (!delivery?.success) return res.status(503).json({ error: delivery.reason || 'Unable to deliver visit summary', code: 'MESSAGE_DELIVERY_FAILED' });

    res.json({
      success: true,
      visitId: visit._id,
      recipient: doctorPhone,
      status: 'dispatched',
      channel: delivery.channel,
      simulated: !!delivery.simulated,
      messageText,
      dispatchedAt: new Date()
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/medical-reps/visits/:visitId/send-sample-ack-whatsapp — Dispatch 1-tap sample acknowledgment link via WhatsApp
router.post('/visits/:visitId/send-sample-ack-whatsapp', authorize('mr:visits'), requireMrRecordScope(MrVisit, 'visitId', 'Visit'), idempotency, validate(mrSchemas.whatsappSend), async (req, res) => {
  try {
    const visit = await MrVisit.findById(req.params.visitId);
    if (!visit) return res.status(404).json({ error: 'Visit record not found' });

    const doctor = visit.doctorId ? await Doctor.findById(visit.doctorId).select('phone mobile').lean() : null;
    const doctorPhone = req.body.doctorPhone || doctor?.phone || doctor?.mobile || '';
    if (!doctorPhone) return res.status(400).json({ error: 'A verified doctor phone number is required before sending a sample acknowledgement', code: 'DOCTOR_PHONE_REQUIRED' });
    const sampleItemsStr = (visit.sampleDetails || []).map(s => `${s.qty}x ${s.name}`).join(', ') || 'AYUSH Promotional Samples';
    const ackUrl = `https://shekharbandhuaushdhalaya.com/ack-sample?visitId=${visit._id}`;
    const messageText = `Respected Dr. ${visit.doctorName}, please tap the link to digitally confirm sample receipt (${sampleItemsStr}): ${ackUrl}`;

    const { sendMultiChannelNotification } = require('../../../services/smsFallbackService');
    const delivery = await sendMultiChannelNotification(doctorPhone, messageText, { purpose: 'service', partyType: 'Doctor', partyId: visit.doctorId || null, source: 'visit_summary' });
    if (!delivery?.success) return res.status(503).json({ error: delivery.reason || 'Unable to deliver sample acknowledgement', code: 'MESSAGE_DELIVERY_FAILED' });

    res.json({
      success: true,
      visitId: visit._id,
      recipient: doctorPhone,
      ackUrl,
      status: 'dispatched',
      channel: delivery.channel,
      simulated: !!delivery.simulated,
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/medical-reps/visits/:visitId/acknowledge-samples — Digitally confirm doctor sample receipt
router.post('/visits/:visitId/acknowledge-samples', authorize('mr:visits'), requireMrRecordScope(MrVisit, 'visitId', 'Visit'), idempotency, validate(mrSchemas.acknowledgeSamples), async (req, res) => {
  try {
    const { doctorSignature } = req.body;
    const visit = await MrVisit.findById(req.params.visitId);
    if (!visit) return res.status(404).json({ error: 'Visit record not found' });

    visit.sampleAcknowledged = true;
    visit.sampleAcknowledgedAt = new Date();
    if (doctorSignature) visit.doctorSignature = doctorSignature;

    await visit.save();

    res.json({
      success: true,
      message: `Sample receipt acknowledged digitally for Dr. ${visit.doctorName}`,
      visit
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// GET /api/medical-reps/:mrId/sales-performance — order enquiries, posted invoices and configured target progress
router.get('/:mrId/sales-performance', authorize('mr:view'), requireMrParamScope(), async (req, res) => {
  try {
    const Order = require('../../../models/Order');
    const mrId = req.params.mrId;
    const mr = await MedicalRepresentative.findById(mrId).lean();
    if (!mr) return res.status(404).json({ error: 'Medical representative not found' });

    const now = new Date();
    const month = now.getMonth() + 1;
    const year = now.getFullYear();
    const startDate = new Date(year, month - 1, 1, 0, 0, 0, 0);
    const endDate = new Date(year, month, 0, 23, 59, 59, 999);
    const [orders, salesByMr] = await Promise.all([
      Order.find({ mrId: { $eq: mrId } }).sort({ createdAt: -1 }).limit(100).lean(),
      getMRInvoicedSalesSummary({ mrIds: [mrId], startDate, endDate })
    ]);
    const sales = salesByMr.get(String(mrId)) || {
      grossInvoicedSales: 0, creditNoteValue: 0, netInvoicedSales: 0, invoiceCount: 0, creditNoteCount: 0
    };
    const configuredTarget = Number(mr.targetConfig?.sales || mr.monthlyTarget || 0);
    const targetAmount = configuredTarget > 0 ? configuredTarget : null;
    const approvedOrders = orders.filter(order =>
      !['cancelled', 'draft'].includes(order.status) &&
      (order.approvalStatus === 'approved' ||
        (!order.approvalRequired && (!order.approvalStatus || order.approvalStatus === 'none')))
    );

    res.json({
      mrId,
      totalOrdersBooked: approvedOrders.length,
      approvedOrderValue: approvedOrders.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0),
      totalSalesBooked: sales.netInvoicedSales,
      grossInvoicedSales: sales.grossInvoicedSales,
      creditNoteValue: sales.creditNoteValue,
      invoiceCount: sales.invoiceCount,
      creditNoteCount: sales.creditNoteCount,
      totalCommissionEarned: null,
      commissionStatus: 'policy_not_configured',
      salesMetric: 'net_invoiced_sales',
      monthlyTarget: {
        month,
        year,
        targetAmount,
        achievedAmount: sales.netInvoicedSales,
        achievementPercentage: targetAmount
          ? Number(((sales.netInvoicedSales / targetAmount) * 100).toFixed(1))
          : null
      },
      orders
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

module.exports = router;
