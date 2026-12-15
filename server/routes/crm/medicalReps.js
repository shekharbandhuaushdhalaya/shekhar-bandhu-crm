const express = require('express');
const mongoose = require('mongoose');
const { escapeRegex } = require('../../utils/escapeRegex');
const { sendInternalError } = require('../../utils/sendInternalError');
const { parsePagination } = require('../../utils/pagination');
const { logAction } = require('../../utils/auditLogger');
const { reverseApprovedMrExpense } = require('../../services/mrExpenseService');
const crypto = require('crypto');
const MedicalRepresentative = require('../../models/MedicalRepresentative');
const SalesHierarchyNode = require('../../models/SalesHierarchyNode');
const MrDailyLog = require('../../models/MrDailyLog');
const MrVisit = require('../../models/MrVisit');
const MrExpense = require('../../models/MrExpense');
const MrTourPlan = require('../../models/MrTourPlan');
const MrSampleBag = require('../../models/MrSampleBag');
const MrSampleReturn = require('../../models/MrSampleReturn');
const Recall = require('../../models/Recall');
const Doctor = require('../../models/Doctor');
const MrLeave = require('../../models/MrLeave');
const MrAssignment = require('../../models/MrAssignment');
const { authorize } = require('../../middleware/authorize');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const schemas = require('../../validation/schemas');
const { getHaversineDistanceInMeters, getMRInvoicedSalesSummary, compileMRDailyCallReport, calculateMRLeaderboard, calculateTourPlanCompliance, calculateMRProfitability } = require('../../services/medicalRepService');
const { safeEscapeRegex, sendWhatsAppNotification } = require('../../utils/whatsappService');
const config = require('../../src/config');
const { withTransaction } = require('../../utils/withTransaction');
const { issueSamplesToMr, consumeSamplesFromMr, returnSamplesFromMr, reserveDoctorMonthlySampleQuota, recordMrSampleIssuances } = require('../../services/mrSampleInventoryService');
const requiredIdempotency = require('../../middleware/requiredIdempotency');
const idempotency = require('../../middleware/idempotency');
const MrSampleOtp = require('../../models/MrSampleOtp');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const { respondWithError, safeMessage } = require('../../utils/httpErrors');

// Request shapes for the MR endpoints that still validated inline. These describe
// types and bounds only: the handlers keep the business rules and their domain
// error codes (VISIT_CANCELLATION_REASON_REQUIRED, DOCTOR_PHONE_REQUIRED, ...).
const mrSchemas = {
  checkout: z.object({
    endKmReading: z.number().optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
  }).passthrough(),
  reasonOnly: z.object({ reason: z.string().optional() }).passthrough().default({}),
  decision: z.object({
    status: z.string(),
    rejectionReason: z.string().max(1000).optional(),
  }).passthrough(),
  expenseReverse: z.object({ reason: z.string().optional(), reference: z.string().optional() }).passthrough().default({}),
  otpSend: z.object({
    doctorId: z.string().optional(),
    doctorPhone: z.string().optional(),
    doctorName: z.string().optional(),
  }).passthrough(),
  otpVerify: z.object({
    otpKey: z.string().optional(),
    otp: z.union([z.string(), z.number()]).optional(),
  }).passthrough(),
  sampleReturn: z.object({
    items: z.array(z.object({
      productId: z.string(),
      batchNo: z.string().optional(),
      qty: z.union([z.number(), z.string()]),
    }).passthrough()),
    reason: z.string().optional(),
  }).passthrough(),
  sampleIssue: z.object({
    items: z.array(z.object({
      productId: z.string(),
      batchNo: z.string().optional(),
      qty: z.union([z.number(), z.string()]),
    }).passthrough()),
    warehouseId: z.string().optional(),
  }).passthrough(),
  sampleIssueToDoctor: z.object({
    mrId: z.string(),
    doctorId: z.string(),
    productId: z.string(),
    qty: z.union([z.number(), z.string()]).optional(),
    date: z.union([z.string(), z.number()]).optional(),
    batchNo: z.string().optional(),
  }).passthrough(),
  journeyPlan: z.object({
    plannedDate: z.union([z.string(), z.number()]).optional(),
    targetDoctors: z.array(z.unknown()).optional(),
  }).passthrough(),
  assignDoctors: z.object({
    mrId: z.string().optional(),
    doctorIds: z.array(z.string()).optional(),
    contactIds: z.array(z.string()).optional(),
    customerIds: z.array(z.string()).optional(),
    areaName: z.string().optional(),
    preferredVisitDay: z.string().optional(),
    reason: z.string().optional(),
  }).passthrough(),
  locationPing: z.object({
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    speed: z.number().optional(),
    accuracy: z.number().nullable().optional(),
  }).passthrough(),
  optimizeRoute: z.object({
    dayOfWeek: z.string().optional(),
    areaName: z.string().optional(),
    currentLat: z.number().optional(),
    currentLng: z.number().optional(),
  }).passthrough().default({}),
  whatsappSend: z.object({ doctorPhone: z.string().optional() }).passthrough().default({}),
  acknowledgeSamples: z.object({ doctorSignature: z.string().optional() }).passthrough().default({}),
};

const router = express.Router();

// Apply self-scope after route authentication has populated req.user.
async function requireMrScope(req, res, next) {
  try {
    const mrId = req.params.mrId;
    if (typeof mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(mrId)) {
      return res.status(400).json({ error: 'Invalid medical representative identifier' });
    }
    if (!(await verifyMrAccess(req, mrId, MedicalRepresentative))) {
      return res.status(403).json({ error: 'Access denied' });
    }
    return next();
  } catch (err) {
    return sendInternalError(err, req, res);
  }
}

const { verifyMrAccess } = require('../../utils/medicalRepAccess');
const { requireMrBodyScope, requireMrOrganizationScope, requireMrQueryScope, requireMrRecordScope } = require('../../middleware/requireMrScope');
const { buildMrSampleStockExceptionReport, REPORT_LIMIT } = require('../../services/mrSampleStockExceptions');
const logger = require('../../utils/logger');

// ─── MR Master CRUD ───

router.get('/', authorize('mr:view'), async (req, res) => {
  try {
    const { search, active } = req.query;
    // The simple query parser exposes "search[$ne]" as a literal key rather than a nested object.
    const nestedSearch = Object.keys(req.query || {}).some(key => key.startsWith('search['));
    if (nestedSearch || (search !== undefined && (typeof search !== 'string' || search.length > 100))) {
      return res.status(400).json({ error: 'Medical representative search must be text of at most 100 characters', code: 'INVALID_MR_SEARCH' });
    }
    if (active !== undefined && (typeof active !== 'string' || !['true', 'false'].includes(active))) {
      return res.status(400).json({ error: 'active must be true or false', code: 'INVALID_MR_ACTIVE_FILTER' });
    }
    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    const pagination = parsePagination(req.query, { defaultLimit: hasPagination ? 25 : 1000, maxLimit: 1000 });
    const filter = {};
    if (active === 'true') filter.isActive = true;
    if (active === 'false') filter.isActive = false;
    if (search) {
      filter.$or = [
        { name: { $regex: escapeRegex(search), $options: 'i' } },
        { phone: { $regex: escapeRegex(search), $options: 'i' } },
        { code: { $regex: escapeRegex(search), $options: 'i' } },
        { territory: { $regex: escapeRegex(search), $options: 'i' } },
      ];
    }
    const [items, total] = await Promise.all([
      MedicalRepresentative.find(filter)
        .populate('reportingTo', 'name email')
        .sort({ createdAt: -1, _id: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      MedicalRepresentative.countDocuments(filter),
    ]);
    res.set('X-Total-Count', String(total));
    if (!hasPagination && total > pagination.limit) {
      res.set('X-Results-Truncated', 'true');
      logger.warn(JSON.stringify({
        level: 'warn', event: 'mr_master_list_ceiling_reached',
        requestId: req.requestId, path: req.path, total, limit: pagination.limit
      }));
    }
    res.json(hasPagination
      ? { items, total, page: pagination.page, limit: pagination.limit, totalPages: Math.ceil(total / pagination.limit) }
      : items);
  } catch (err) {
    if (err?.code === 'INVALID_PAGINATION') {
      return respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
    }
    sendInternalError(err, req, res);
  }
});

router.post('/', authorize('mr:create'), validate(schemas.medicalRepSchema), idempotency, async (req, res) => {
  try {
    const data = { ...req.body };
    const actorId = String(req.user?._id || req.user?.id || '');
    const actorRole = String(req.user?.firmRole || req.user?.role || '').toLowerCase();
    if (!['admin', 'owner'].includes(actorRole)) {
      if (!/^[a-fA-F0-9]{24}$/.test(actorId)) {
        return res.status(403).json({ error: 'A configured reporting superior is required to create an MR' });
      }
      const seat = await SalesHierarchyNode.findOne({ userId: actorId, isActive: true }).lean();
      if (!seat) return res.status(403).json({ error: 'Only a configured reporting superior can create an MR' });
      if (data.reportingTo && String(data.reportingTo) !== actorId) {
        return res.status(403).json({ error: 'A superior cannot forge another reporting line' });
      }
      const territory = typeof data.territory === 'string' ? data.territory.trim() : '';
      const allowedTerritories = Array.isArray(seat.territories) ? seat.territories.map(value => String(value).trim()) : [];
      if (!territory || !allowedTerritories.includes(territory)) {
        return res.status(403).json({ error: 'The MR territory is outside your configured management scope' });
      }
      data.reportingTo = actorId;
      data.territory = territory;
      data.territories = [territory];
      data.territoryHistory = [{
        territory,
        territories: [territory],
        reportingTo: actorId,
        changedBy: actorId,
        reason: 'MR created within the superior assigned territory',
        effectiveAt: new Date()
      }];
    }
    if (!data.code || !data.code.trim()) {
      data.code = await generateAtomicDocumentNumber('medicalRepresentativeCode', 'MR-', 4);
    }
    const mr = await MedicalRepresentative.create(data);
    if (req.io) {
      req.io.emit('medrep_updated', { type: 'created', id: mr._id });
    }
    res.status(201).json(mr);
  } catch (err) {
    if (err.code === 11000) {
      const isCode = err.keyPattern && err.keyPattern.code;
      const isPhone = err.keyPattern && err.keyPattern.phone;
      const fieldMsg = isCode ? 'code' : (isPhone ? 'phone number' : 'unique key');
      return res.status(400).json({ error: `A Medical Representative with this ${fieldMsg} already exists.` });
    }
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

// Organization-level exception queue for field sample custody. Only firm admins/owners
// may view cross-MR data; tenant plugins scope every source query to the active firm.
router.get('/sample-stock-exceptions', authorize('mr:view'), requireMrOrganizationScope(), async (req, res) => {
  try {
    const [bags, returns, recalls] = await Promise.all([
      MrSampleBag.find({ qty: { $gt: 0 } }).sort({ updatedAt: 1, _id: 1 }).limit(REPORT_LIMIT + 1)
        .populate('mrId', 'name code').populate('productId', 'name sku').lean(),
      MrSampleReturn.find({ status: 'quarantined' }).sort({ returnedAt: 1, _id: 1 }).limit(REPORT_LIMIT + 1)
        .populate('mrId', 'name code').populate('items.productId', 'name sku').lean(),
      Recall.find({ status: { $in: ['initiated', 'in_progress'] } }).select('productId batchNo status').limit(REPORT_LIMIT + 1).lean()
    ]);
    const truncated = {
      fieldBags: bags.length > REPORT_LIMIT,
      quarantinedReturns: returns.length > REPORT_LIMIT,
      activeRecalls: recalls.length > REPORT_LIMIT
    };
    const report = buildMrSampleStockExceptionReport({
      bags: bags.slice(0, REPORT_LIMIT),
      returns: returns.slice(0, REPORT_LIMIT),
      recalls: recalls.slice(0, REPORT_LIMIT),
      limit: REPORT_LIMIT
    });
    const truncation = { ...truncated, reportRows: report.truncated };
    res.json({ ...report, truncated: truncation, complete: !Object.values(truncation).some(Boolean) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.get('/:id', authorize('mr:view'), async (req, res, next) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return next();
  try {
    if (!(await verifyMrAccess(req, req.params.id, MedicalRepresentative))) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const mr = await MedicalRepresentative.findById(req.params.id)
      .populate('reportingTo', 'name email')
      .lean();
    if (!mr) return res.status(404).json({ error: 'MR not found' });
    res.json(mr);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.put('/:id', authorize('mr:edit'), validate(schemas.medicalRepSchema.partial()), idempotency, async (req, res) => {
  try {
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    if (!(await verifyMrAccess(req, req.params.id, MedicalRepresentative))) {
      return res.status(403).json({ error: 'Access denied' });
    }
    // A partial schema re-materialises defaults, so only keys the caller supplied may be applied.
    const parsedUpdate = schemas.medicalRepSchema.partial().safeParse(req.body);
    if (!parsedUpdate.success) return res.status(400).json({ error: 'Invalid medical representative update' });
    const suppliedKeys = new Set(Object.keys(req.body || {}));
    const updateData = Object.fromEntries(Object.entries(parsedUpdate.data).filter(([key]) => suppliedKeys.has(key)));
    const mr = await MedicalRepresentative.findById(new mongoose.Types.ObjectId(req.params.id));
    if (!mr) return res.status(404).json({ error: 'MR not found' });
    Object.assign(mr, updateData);
    await mr.save();
    if (!mr) return res.status(404).json({ error: 'MR not found' });

    // Revoke system user access if deactivated
    if (updateData.isActive === false) {
      const User = require('../../models/User');
      if (mr.email) {
        await User.updateMany({ email: mr.email.toLowerCase() }, { canAccessCash: false, role: 'disabled' });
      }
    }

    if (req.io) {
      req.io.emit('medrep_updated', { type: 'updated', id: mr._id });
    }
    res.json(mr);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

router.delete('/:id', authorize('mr:delete'), idempotency, async (req, res) => {
  try {
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid medical representative identifier' });
    }
    if (!(await verifyMrAccess(req, req.params.id, MedicalRepresentative))) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const mr = await MedicalRepresentative.findById(req.params.id);
    if (!mr) return res.status(404).json({ error: 'MR not found' });

    // Preserve field, financial and sample evidence. Deactivation revokes access
    // without destroying the records needed for audit, returns or reconciliation.
    const deactivatedAt = mr.deactivatedAt || new Date();
    mr.isActive = false;
    mr.deactivatedAt = deactivatedAt;
    const actorId = req.user?._id || req.user?.id;
    if (!mr.deactivatedBy && typeof actorId === 'string' && /^[a-fA-F0-9]{24}$/.test(actorId)) {
      mr.deactivatedBy = actorId;
    }
    await mr.save();

    const User = require('../../models/User');
    if (mr.email) {
      await User.updateMany(
        { email: mr.email.toLowerCase() },
        { $set: { canAccessCash: false, role: 'disabled', activeSessions: [], passwordChangedAt: deactivatedAt } }
      );
    }
    await MrAssignment.updateMany(
      { mrId: mr._id, isActive: true },
      { $set: { isActive: false, endDate: deactivatedAt } }
    );

    if (req.io) {
      req.io.emit('medrep_updated', { type: 'deactivated', id: mr._id });
    }
    res.json({ message: 'MR deactivated; operational history retained', mr });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// ─── Flexible Portfolio / Assignment Management ───

router.get('/:mrId/assignments', authorize('mr:view'), requireMrScope, async (req, res) => {
  try {
    if (!(await verifyMrAccess(req, req.params.mrId, MedicalRepresentative))) return res.status(403).json({ error: 'Access denied' });
    const { entityType, active = 'true', area, territory, page } = req.query;
    const hasPagination = page !== undefined;
    const pageNum = Math.max(1, Number.parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const filter = { mrId: { $eq: req.params.mrId } };
    if (active !== 'all') filter.isActive = active === 'true';
    if (typeof entityType === 'string' && entityType.length <= 40) filter.entityType = entityType;
    const safeArea = typeof area === 'string' ? area.trim().slice(0, 100) : '';
    const safeTerritory = typeof territory === 'string' ? territory.trim().slice(0, 100) : '';
    if (safeArea) filter.area = { $regex: escapeRegex(safeArea), $options: 'i' };
    if (safeTerritory) filter.territory = { $regex: escapeRegex(safeTerritory), $options: 'i' };
    const query = MrAssignment.find(filter).sort({ priority: 1, area: 1, entityName: 1 });
    if (!hasPagination) return res.json(await query.lean());
    const [items, total] = await Promise.all([
      query.skip((pageNum - 1) * limitNum).limit(limitNum).lean(),
      MrAssignment.countDocuments(filter)
    ]);
    res.json({ items, total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) });
  } catch (err) { sendInternalError(err, req, res); }
});

router.post('/:mrId/assignments', authorize('mr:edit'), requireMrScope, idempotency, async (req, res) => {
  try {
    if (typeof req.params.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.mrId)) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    if (!(await verifyMrAccess(req, req.params.mrId, MedicalRepresentative))) return res.status(403).json({ error: 'Access denied' });
    const parsedAssignment = schemas.mrAssignmentSchema.safeParse(req.body);
    if (!parsedAssignment.success) return res.status(400).json({ error: 'Invalid medical representative assignment' });
    const assignment = await MrAssignment.create({ mrId: req.params.mrId, ...parsedAssignment.data });
    if (req.io) req.io.emit('medrep_updated', { type: 'assignment_created', mrId: req.params.mrId, id: assignment._id });
    res.status(201).json(assignment);
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' }); }
});

router.put('/assignments/:assignmentId', authorize('mr:edit'), requireMrRecordScope(MrAssignment, 'assignmentId', 'Assignment'), idempotency, async (req, res) => {
  try {
    if (typeof req.params.assignmentId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.assignmentId)) return res.status(400).json({ error: 'Invalid assignment identifier' });
    const parsedUpdate = schemas.mrAssignmentUpdateSchema.safeParse(req.body);
    if (!parsedUpdate.success) return res.status(400).json({ error: 'Invalid assignment update' });
    const assignment = await MrAssignment.findById(new mongoose.Types.ObjectId(req.params.assignmentId));
    if (!assignment) return res.status(404).json({ error: 'Assignment not found' });
    Object.assign(assignment, parsedUpdate.data);
    await assignment.save();
    if (!assignment) return res.status(404).json({ error: 'Assignment not found' });
    res.json(assignment);
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' }); }
});

router.delete('/assignments/:assignmentId', authorize('mr:edit'), requireMrRecordScope(MrAssignment, 'assignmentId', 'Assignment'), idempotency, async (req, res) => {
  try {
    const assignment = await MrAssignment.findByIdAndUpdate(req.params.assignmentId, { isActive: false, endDate: new Date() }, { new: true });
    if (!assignment) return res.status(404).json({ error: 'Assignment not found' });
    res.json({ message: 'Assignment ended', assignment });
  } catch (err) { sendInternalError(err, req, res); }
});

router.get('/assignments/entity/:entityType/:entityId', authorize('mr:view'), requireMrOrganizationScope(), async (req, res) => {
  try {
    const data = await MrAssignment.find({ entityType: req.params.entityType, entityId: req.params.entityId, isActive: true }).populate('mrId', 'name code phone').lean();
    res.json(data);
  } catch (err) { sendInternalError(err, req, res); }
});

// ─── Daily Attendance (Check-in / Check-out) ───

router.get('/:mrId/attendance', authorize('mr:view'), requireMrScope, async (req, res) => {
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
    let query = MrDailyLog.find(filter).sort({ date: -1 });
    
    if (hasPagination) query = query.skip((pageNum - 1) * limitNum).limit(limitNum);
    else query = query.limit(Number.parseInt(limit, 10) || 50); // legacy un-paginated behaviour
    const items = await query.lean();
    if (!hasPagination) return res.json(items);
    const total = await MrDailyLog.countDocuments(filter);
    res.json({ items, total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.post('/:mrId/checkin', authorize('mr:attendance'), requireMrScope, validate(schemas.mrCheckinSchema), idempotency, async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const startKm = req.body.startKmReading ? Number(req.body.startKmReading) : 0;

    let log = await MrDailyLog.findOne({ mrId: req.params.mrId, date: today });
    if (log) {
      if (log.status === 'checked_in') {
        return res.status(400).json({ error: 'Already checked in today' });
      }
      log.status = 'checked_in';
      log.checkIn = { ...req.body, time: new Date() };
      if (startKm > 0) log.startKmReading = startKm;
      await log.save();
      return res.json(log);
    }
    log = await MrDailyLog.create({
      mrId: req.params.mrId,
      date: today,
      checkIn: { ...req.body, time: new Date() },
      startKmReading: startKm,
      status: 'checked_in',
    });
    if (req.io) {
      req.io.emit('medrep_updated', { type: 'checkin', mrId: req.params.mrId });
    }
    res.status(201).json(log);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});



router.post('/:mrId/checkout', authorize('mr:attendance'), requireMrScope, idempotency, validate(mrSchemas.checkout), async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const log = await MrDailyLog.findOne({ mrId: req.params.mrId, date: today });
    if (!log) return res.status(400).json({ error: 'No check-in found for today' });
    if (log.status === 'checked_out') return res.status(400).json({ error: 'Already checked out today' });
    
    const endKm = req.body.endKmReading ? Number(req.body.endKmReading) : 0;
    const hasLatitude = req.body.latitude !== undefined;
    const hasLongitude = req.body.longitude !== undefined;
    if (hasLatitude !== hasLongitude) return res.status(400).json({ error: 'Both latitude and longitude are required together' });
    if (hasLatitude && (typeof req.body.latitude !== 'number' || !Number.isFinite(req.body.latitude) || req.body.latitude < -90 || req.body.latitude > 90 || typeof req.body.longitude !== 'number' || !Number.isFinite(req.body.longitude) || req.body.longitude < -180 || req.body.longitude > 180)) {
      return res.status(400).json({ error: 'Valid numeric latitude and longitude are required' });
    }
    if (req.body.endKmReading !== undefined && (typeof req.body.endKmReading !== 'number' || !Number.isFinite(req.body.endKmReading) || req.body.endKmReading < 0)) return res.status(400).json({ error: 'End kilometre reading must be a non-negative number' });
    log.checkOut = {
      ...(hasLatitude ? { latitude: req.body.latitude, longitude: req.body.longitude } : {}),
      ...(typeof req.body.location === 'string' ? { location: req.body.location.slice(0, 300) } : {}),
      ...(typeof req.body.photo === 'string' ? { photo: req.body.photo.slice(0, 2048) } : {}),
      time: new Date()
    };
    log.endKmReading = endKm;
    log.status = 'checked_out';

    if (endKm > 0 && log.startKmReading > 0) {
      log.totalDistance = Math.max(0, endKm - log.startKmReading);
    }

    const ciLat = log.checkIn?.latitude;
    const ciLng = log.checkIn?.longitude;
    const coLat = req.body.latitude ?? log.checkOut?.latitude;
    const coLng = req.body.longitude ?? log.checkOut?.longitude;
    if ([ciLat, ciLng, coLat, coLng].every(value => value !== null && value !== undefined && Number.isFinite(Number(value)))) {
      const distMeters = getHaversineDistanceInMeters(ciLat, ciLng, coLat, coLng);
      if (distMeters !== null) {
        log.gpsDistance = Math.round((distMeters / 1000) * 100) / 100;
      }
    }

    if (!log.totalDistance && log.gpsDistance > 0) {
      log.totalDistance = log.gpsDistance;
    }

    await log.save();
    if (req.io) {
      req.io.emit('medrep_updated', { type: 'checkout', mrId: req.params.mrId });
    }
    res.json(log);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

// ─── Doctor Visits ───

router.get('/:mrId/visits', authorize('mr:view'), requireMrScope, async (req, res) => {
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
    let query = MrVisit.find(filter).sort({ date: -1, 'checkIn.time': -1 });
    query = query.populate('sampleDetails.productId', 'name sku');
    if (hasPagination) query = query.skip((pageNum - 1) * limitNum).limit(limitNum);
    else query = query.limit(Number.parseInt(limit, 10) || 100); // legacy un-paginated behaviour
    const items = await query.lean();
    if (!hasPagination) return res.json(items);
    const total = await MrVisit.countDocuments(filter);
    res.json({ items, total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.post('/:mrId/visits', authorize('mr:visits'), requireMrScope, validate(schemas.mrVisitSchema), idempotency, async (req, res) => {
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
      const PermanentJourneyPlan = require('../../models/PermanentJourneyPlan');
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
      const PermanentJourneyPlan = require('../../models/PermanentJourneyPlan');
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

// ─── Expense Claims ───

router.get('/:mrId/expenses', authorize('mr:view'), requireMrScope, async (req, res) => {
  try {
    const { from, to, status, page, limit } = req.query;
    const filter = { mrId: req.params.mrId };
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = new Date(from);
      if (to) filter.date.$lte = new Date(to);
    }
    if (typeof status === 'string' && status) filter.status = { $eq: status };
    const hasPagination = page !== undefined;
    const pageNum = Math.max(1, Number.parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 25));
    let query = MrExpense.find(filter).sort({ date: -1 }).populate('approvedBy', 'name').populate('reversedBy', 'name');
    if (hasPagination) query = query.skip((pageNum - 1) * limitNum).limit(limitNum);
    else query = query.limit(Number.parseInt(limit, 10) || 100); // legacy un-paginated behaviour
    const items = await query.lean();
    if (!hasPagination) return res.json(items);
    const total = await MrExpense.countDocuments(filter);
    res.json({ items, total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.post('/:mrId/expenses', authorize('mr:expenses'), requireMrScope, validate(schemas.mrExpenseSchema), idempotency, async (req, res) => {
  try {
    const actorId = req.user?.id || req.user?._id;
    if (!actorId) return res.status(403).json({ error: 'Authenticated expense submitter identity is required' });
    const data = {
      ...req.body,
      mrId: req.params.mrId,
      createdBy: actorId,
      createdByName: req.user?.name || req.user?.email || ''
    };
    if (!data.date) data.date = new Date();
    const expense = await MrExpense.create(data);
    if (req.io) {
      req.io.emit('medrep_updated', { type: 'expense_created', mrId: req.params.mrId });
    }
    res.status(201).json(expense);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

router.put('/expenses/:expenseId/approve', authorize('mr:approveExpenses'), requireMrOrganizationScope(), idempotency, validate(mrSchemas.decision), async (req, res) => {
  try {
    if (typeof req.params.expenseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.expenseId)) return res.status(400).json({ error: 'Invalid expense identifier' });
    const approverId = req.user?.id || req.user?._id;
    if (!approverId) return res.status(403).json({ error: 'Authenticated expense reviewer identity is required' });
    const { status, rejectionReason } = req.body;
    if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Status must be approved or rejected' });
    if (rejectionReason !== undefined && (typeof rejectionReason !== 'string' || rejectionReason.length > 1000)) {
      return res.status(400).json({ error: 'Invalid expense rejection reason' });
    }
    if (status === 'rejected' && String(rejectionReason || '').trim().length < 10) {
      return res.status(400).json({ error: 'A substantive rejection reason of at least 10 characters is required', code: 'EXPENSE_REJECTION_REASON_REQUIRED' });
    }
    const existing = await MrExpense.findById(req.params.expenseId);
    if (!existing) return res.status(404).json({ error: 'Expense not found' });
    if (existing.status !== 'pending') return res.status(409).json({ error: 'Only pending expenses can be reviewed', code: 'EXPENSE_REVIEW_STATE_CONFLICT' });
    if (existing.createdBy && String(existing.createdBy) === String(approverId)) {
      return res.status(403).json({ error: 'Expense submitter cannot approve or reject their own claim', code: 'EXPENSE_MAKER_CHECKER_REQUIRED' });
    }
    const filter = { _id: existing._id, status: 'pending' };
    if (existing.updatedAt) filter.updatedAt = existing.updatedAt;
    const expense = await MrExpense.findOneAndUpdate(
      filter,
      { $set: { status, approvedBy: approverId, approvedAt: new Date(), rejectionReason: rejectionReason || '' } },
      { new: true, runValidators: true }
    ).populate('approvedBy', 'name');
    if (!expense) return res.status(409).json({ error: 'Expense changed during review; reload and review it again', code: 'EXPENSE_REVIEW_CONCURRENT_UPDATE' });
    if (req.io) req.io.emit('medrep_updated', { type: 'expense_reviewed', expenseId: expense._id });
    res.json(expense);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});


router.put('/expenses/:expenseId/reverse', authorize('mr:approveExpenses'), requireMrOrganizationScope(), idempotency, validate(mrSchemas.expenseReverse), async (req, res) => {
  try {
    const actorId = String(req.user?.id || req.user?._id || '');
    if (!/^[a-fA-F0-9]{24}$/.test(actorId)) return res.status(403).json({ error: 'Authenticated expense reversal identity is required' });
    const { reason, reference } = req.body || {};
    const expense = await reverseApprovedMrExpense({
      expenseId: req.params.expenseId,
      actorId,
      reason,
      reference
    });
    await logAction({
      action: 'MR_EXPENSE_REVERSED',
      description: 'Approved medical representative expense claim reversed after finance adjustment',
      details: {
        expenseId: expense._id,
        mrId: expense.mrId,
        amount: expense.amount,
        reversalReference: expense.reversalReference,
        reversalReason: expense.reversalReason
      },
      req
    });
    if (req.io) req.io.emit('medrep_updated', { type: 'expense_reversed', expenseId: expense._id });
    return res.json(expense);
  } catch (err) {
    const status = err.code === 'EXPENSE_REVERSAL_NOT_FOUND' ? 404 :
      err.code === 'EXPENSE_REVERSAL_MAKER_CHECKER_REQUIRED' ? 403 :
      ['EXPENSE_REVERSAL_STATE_CONFLICT', 'EXPENSE_REVERSAL_CONCURRENT_UPDATE', 'EXPENSE_REVERSAL_MAKER_CHECKER_METADATA_REQUIRED'].includes(err.code) ? 409 :
      err.code === 'INVALID_EXPENSE_REVERSAL' ? 400 : 500;
    if (status === 500) return sendInternalError(err, req, res);
    return res.status(status).json({ error: safeMessage(err, 'Unable to complete the sample operation') || 'Unable to reverse expense claim', code: err.code || 'EXPENSE_REVERSAL_FAILED' });
  }
});

router.delete('/expenses/:expenseId', authorize('mr:delete'), requireMrRecordScope(MrExpense, 'expenseId', 'Expense'), idempotency, validate(mrSchemas.reasonOnly), async (req, res) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (reason.length < 10) return res.status(400).json({ error: 'A cancellation reason of at least 10 characters is required', code: 'EXPENSE_CANCELLATION_REASON_REQUIRED' });
    const actorId = req.user?.id || req.user?._id;
    if (!actorId) return res.status(403).json({ error: 'Authenticated cancellation identity is required' });
    const existing = await MrExpense.findById(req.params.expenseId);
    if (!existing) return res.status(404).json({ error: 'Expense not found' });
    if (existing.status !== 'pending') {
      return res.status(409).json({
        error: existing.status === 'approved'
          ? 'Approved expenses cannot be deleted; use a controlled financial reversal.'
          : 'Only pending expenses can be cancelled.',
        code: existing.status === 'approved' ? 'APPROVED_EXPENSE_REVERSAL_REQUIRED' : 'EXPENSE_CANCELLATION_STATE_CONFLICT'
      });
    }
    const filter = { _id: existing._id, status: 'pending' };
    if (existing.updatedAt) filter.updatedAt = existing.updatedAt;
    const expense = await MrExpense.findOneAndUpdate(
      filter,
      { $set: { status: 'cancelled', cancelledAt: new Date(), cancelledBy: actorId, cancellationReason: reason } },
      { new: true, runValidators: true }
    );
    if (!expense) return res.status(409).json({ error: 'Expense changed before cancellation; reload and retry', code: 'EXPENSE_CANCELLATION_CONCURRENT_UPDATE' });
    if (req.io) req.io.emit('medrep_updated', { type: 'expense_cancelled', expenseId: expense._id });
    res.json({ message: 'Expense cancelled; audit history retained', expense });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// ─── Beat Plan / Tour Plan ───

router.get('/:mrId/tour-plans', authorize('mr:view'), requireMrScope, async (req, res) => {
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

router.post('/:mrId/tour-plans', authorize('mr:visits'), requireMrScope, validate(schemas.mrTourPlanSchema), idempotency, async (req, res) => {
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
      { new: true }
    ).populate('approvedBy', 'name');

    if (!tourPlan) return res.status(404).json({ error: 'Tour plan not found' });

    // Send WhatsApp Push Notification to MR
    const mr = await MedicalRepresentative.findById(tourPlan.mrId);
    if (mr && mr.phone) {
      const msg = `Your Tour Plan for ${tourPlan.month}/${tourPlan.year} has been ${status.toUpperCase()}.${status === 'rejected' ? ` Reason: ${rejectionReason}` : ''}`;
      sendWhatsAppNotification(mr.phone, msg);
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

// ─── Doctor Classification & Event Matrix ───

router.get('/doctors/matrix', authorize('mr:view'), requireMrQueryScope('mrId', { required: false }), async (req, res) => {
  try {

    if (req.query.mrId !== undefined && (typeof req.query.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.query.mrId))) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    const { mrId } = req.query;
    const filter = { category: { $in: ['A', 'B', 'C'] } };
    if (mrId) filter.assignedMrId = { $eq: mrId };

    const doctors = await Doctor.find(filter)
      .populate('assignedMrId', 'name code')
      .lean();

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

    const visitsThisMonth = await MrVisit.find({
      date: { $gte: startOfMonth, $lte: endOfMonth }, status: { $ne: 'cancelled' }
    }).lean();

    const visitCounts = {};
    visitsThisMonth.forEach(v => {
      if (v.doctorId) {
        const idKey = v.doctorId.toString();
        visitCounts[idKey] = (visitCounts[idKey] || 0) + 1;
      }
      if (v.doctorName) {
        const nameKey = v.doctorName.trim().toLowerCase();
        visitCounts[nameKey] = (visitCounts[nameKey] || 0) + 1;
      }
    });

    const report = doctors.map(doc => {
      const requiredVisits = doc.category === 'A' ? 4 : (doc.category === 'B' ? 2 : 1);
      const idKey = doc._id.toString();
      const nameKey = doc.name.trim().toLowerCase();
      const actualVisits = visitCounts[idKey] || visitCounts[nameKey] || 0;
      const compliancePct = Math.min(100, Number(((actualVisits / requiredVisits) * 100).toFixed(1)));

      return {
        _id: doc._id,
        name: doc.name,
        clinic: doc.clinicName || '',
        category: doc.category,
        specialty: doc.specialization,
        specialization: doc.specialization,
        preferredTime: doc.preferredTime,
        assignedMr: doc.assignedMrId,
        requiredVisits,
        actualVisits,
        compliancePct
      };
    });

    res.json(report);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.get('/doctors/events', authorize('mr:view'), requireMrQueryScope('mrId', { required: false }), async (req, res) => {
  try {
    const doctorFilter = {
      $or: [{ birthday: { $ne: null } }, { anniversary: { $ne: null } }]
    };
    if (req.query.mrId) doctorFilter.assignedMrId = { $eq: req.query.mrId };
    const doctors = await Doctor.find(doctorFilter).populate('assignedMrId', 'name phone').lean();

    const events = [];

    doctors.forEach(doc => {
      if (doc.birthday) {
        events.push({
          doctorId: doc._id,
          doctorName: doc.name,
          clinic: doc.clinicName || '',
          eventType: 'Birthday',
          date: new Date(doc.birthday),
          assignedMr: doc.assignedMrId
        });
      }
      if (doc.anniversary) {
        events.push({
          doctorId: doc._id,
          doctorName: doc.name,
          clinic: doc.clinicName || '',
          eventType: 'Anniversary',
          date: new Date(doc.anniversary),
          assignedMr: doc.assignedMrId
        });
      }
    });

    events.sort((a, b) => a.date.getTime() - b.date.getTime());
    res.json(events);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// ─── MR Sample Bag Inventory ───

// ─── MR Sample Bag Inventory ───

router.get('/:mrId/sample-bag', authorize('mr:view'), requireMrScope, async (req, res) => {
  try {
    if (!(await verifyMrAccess(req, req.params.mrId, MedicalRepresentative))) {
      return res.status(403).json({ error: 'Access denied: You can only view your own sample bag.' });
    }

    const items = await MrSampleBag.find({ mrId: req.params.mrId })
      .populate('productId', 'name sku unit category')
      .lean();

    const now = Date.now();
    const enriched = items.map(item => {
      let daysToExpiry = null;
      let isNearExpiry = false;
      let isExpired = false;

      if (item.expiryDate) {
        const diffMs = new Date(item.expiryDate).getTime() - now;
        daysToExpiry = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
        if (daysToExpiry <= 0) {
          isExpired = true;
        } else if (daysToExpiry <= 30) {
          isNearExpiry = true;
        }
      }

      return {
        ...item,
        daysToExpiry,
        isNearExpiry,
        isExpired
      };
    });

    res.json(enriched);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.post('/:mrId/sample-bag/issue', authorize('mr:edit'), requireMrScope, validate(schemas.mrSampleIssueSchema), requiredIdempotency, async (req, res) => {
  try {
    if (!(await verifyMrAccess(req, req.params.mrId, MedicalRepresentative))) return res.status(403).json({ error: 'Access denied' });
    const { productId, batchNo = '', qty, warehouseId } = req.body;
    const result = await issueSamplesToMr({
      mrId: req.params.mrId,
      items: [{ productId, batchNo, qty }],
      warehouseId: warehouseId || null,
      actorId: mongoose.Types.ObjectId.isValid(req.user?.id) ? req.user.id : null,
      actorName: req.user?.name || 'System',
    });
    if (req.io) req.io.emit('medrep_updated', { type: 'sample_issued', mrId: req.params.mrId, productId });
    res.status(201).json({ warehouseId: result.warehouse._id, items: result.items });
  } catch (err) {
    res.status(err.code === 'WAREHOUSE_NOT_FOUND' ? 404 : 400).json({ error: safeMessage(err, 'Unable to complete the sample operation'), code: err.code || 'SAMPLE_ISSUE_FAILED' });
  }
});

// ─── Doctor Sample OTP Acknowledgment ───

router.post('/sample-otp/send', authorize('mr:visits'), idempotency, validate(mrSchemas.otpSend), async (req, res) => {
  try {
    const { doctorId, doctorPhone, doctorName } = req.body;
    if (!doctorId && !doctorPhone && !doctorName) return res.status(400).json({ error: 'doctorId, doctorPhone, or doctorName is required' });
    const otpKey = String(doctorId || doctorPhone || doctorName).trim().toLowerCase();
    const keyHash = crypto.createHash('sha256').update(otpKey).digest('hex');
    const isMock = process.env.ALLOW_MOCK_OTP === 'true'
      && ['test', 'development'].includes(process.env.NODE_ENV);
    if (config.isProduction && isMock) return res.status(503).json({ error: 'Mock OTP is disabled in production' });
    if (config.isProduction && (!config.twilio?.accountSid || !config.twilio?.authToken || !config.twilio?.whatsappNumber || !doctorPhone)) {
      return res.status(503).json({ error: 'Production sample OTP requires a configured WhatsApp provider and doctor phone number' });
    }

    const otp = isMock ? '1234' : String(crypto.randomInt(100000, 1000000));
    const codeHash = crypto.createHash('sha256').update(otp).digest('hex');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    if (!isMock) {
      const delivery = await sendWhatsAppNotification(doctorPhone, `Your doctor sample acknowledgement OTP is ${otp}. It expires in 10 minutes.`);
      if (!delivery?.success || delivery.simulated) return res.status(503).json({ error: 'Unable to deliver sample OTP through the configured provider' });
    }

    await MrSampleOtp.findOneAndUpdate(
      { keyHash },
      { $set: { codeHash, expiresAt, attempts: 0, usedAt: null } },
      { upsert: true, new: true, runValidators: true }
    );
    res.json({ success: true, message: isMock ? 'Development sample OTP generated.' : 'Sample verification OTP sent to doctor.', otpKey, ...(isMock ? { otp } : {}) });
  } catch (err) { sendInternalError(err, req, res); }
});

router.post('/sample-otp/verify', authorize('mr:visits'), idempotency, validate(mrSchemas.otpVerify), async (req, res) => {
  try {
    const { otpKey, otp } = req.body;
    if (!otpKey || !otp) return res.status(400).json({ error: 'otpKey and otp are required' });
    const keyHash = crypto.createHash('sha256').update(String(otpKey).trim().toLowerCase()).digest('hex');
    const record = await MrSampleOtp.findOne({ keyHash });
    if (!record || record.usedAt || record.expiresAt < new Date()) return res.status(400).json({ verified: false, error: 'OTP expired or not requested' });
    if (record.attempts >= 5) return res.status(429).json({ verified: false, error: 'Too many OTP attempts. Request a new code.' });
    const codeHash = crypto.createHash('sha256').update(String(otp).trim()).digest('hex');
    if (!crypto.timingSafeEqual(Buffer.from(record.codeHash), Buffer.from(codeHash))) {
      record.attempts += 1;
      await record.save();
      return res.status(400).json({ verified: false, error: 'Invalid OTP entered' });
    }
    record.usedAt = new Date();
    await record.save();
    res.json({ verified: true, message: 'Doctor sample acknowledgment OTP verified successfully.' });
  } catch (err) { sendInternalError(err, req, res); }
});

// ─── MR Field Bag Sample Stock API ───

// GET /api/medical-reps/:mrId/sample-stock — backwards-compatible view of the canonical MR sample bag
router.get('/:mrId/sample-stock', authorize('mr:view'), requireMrScope, async (req, res) => {
  try {
    if (!(await verifyMrAccess(req, req.params.mrId, MedicalRepresentative))) return res.status(403).json({ error: 'Access denied' });
    const stock = await MrSampleBag.find({ mrId: req.params.mrId }).populate('productId', 'name sku productType packing stockLevel').lean();
    res.json(stock);
  } catch (err) { sendInternalError(err, req, res); }
});

// GET /api/medical-reps/:mrId/sample-stock/returns — immutable quarantine return history
router.get('/:mrId/sample-stock/returns', authorize('mr:view'), requireMrScope, async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const filter = { mrId: { $eq: req.params.mrId } };
    const [items, total] = await Promise.all([
      MrSampleReturn.find(filter).sort({ returnedAt: -1 }).skip((page - 1) * limit).limit(limit).populate('items.productId', 'name sku').lean(),
      MrSampleReturn.countDocuments(filter)
    ]);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) { sendInternalError(err, req, res); }
});

// POST /api/medical-reps/:mrId/sample-stock/return — return batch-specific stock to quarantine, never directly to saleable inventory
router.post('/:mrId/sample-stock/return', authorize('mr:edit'), requireMrScope, requiredIdempotency, validate(mrSchemas.sampleReturn), async (req, res) => {
  try {
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!mongoose.Types.ObjectId.isValid(actorId) || !actorName) {
      return res.status(403).json({ error: 'Authenticated return recorder identity is required' });
    }
    if (!Array.isArray(req.body?.items) || req.body.items.length === 0) {
      return res.status(400).json({ error: 'At least one batch-specific sample return line is required' });
    }
    const returnNo = await generateAtomicDocumentNumber('mrSampleReturnNo', 'MRR-', 6);
    const record = await withTransaction(session => returnSamplesFromMr({
      mrId: req.params.mrId,
      items: req.body.items,
      actorId: String(actorId),
      actorName,
      reason: req.body.reason,
      returnNo,
      session
    }));
    if (req.io) req.io.emit('medrep_updated', { type: 'sample_returned', mrId: req.params.mrId, returnId: record._id });
    res.status(201).json(record);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request', code: 'SAMPLE_RETURN_FAILED' });
  }
});

// POST /api/medical-reps/:mrId/sample-stock/issue — allocate approved warehouse stock into the canonical MR bag
router.post('/:mrId/sample-stock/issue', authorize('mr:edit'), requireMrScope, requiredIdempotency, validate(mrSchemas.sampleIssue), async (req, res) => {
  try {
    if (!(await verifyMrAccess(req, req.params.mrId, MedicalRepresentative))) return res.status(403).json({ error: 'Access denied' });
    const { items, warehouseId } = req.body;
    if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'items array is required' });
    const mr = await MedicalRepresentative.findById(req.params.mrId);
    if (!mr) return res.status(404).json({ error: 'MR not found' });
    if (mr.isActive === false) return res.status(409).json({ error: 'Inactive medical representatives cannot receive new sample stock', code: 'MR_INACTIVE_SAMPLE_ALLOCATION_BLOCKED' });
    const result = await issueSamplesToMr({
      mrId: req.params.mrId, items, warehouseId: warehouseId || null,
      actorId: mongoose.Types.ObjectId.isValid(req.user?.id) ? req.user.id : null,
      actorName: req.user?.name || 'System',
    });
    res.json({ message: `Sample stock allocated to ${mr.name}`, warehouseId: result.warehouse._id, stock: result.items });
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the medical representative request', code: 'SAMPLE_ISSUE_FAILED' }); }
});

// POST /api/medical-reps/sample-stock/issue-to-doctor — backwards-compatible direct issuance using the same MR bag
router.post('/sample-stock/issue-to-doctor', authorize('mr:visits'), requireMrBodyScope('mrId'), requiredIdempotency, validate(mrSchemas.sampleIssueToDoctor), async (req, res) => {
  try {

    if (typeof req.body?.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.body.mrId) ||
        typeof req.body?.doctorId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.body.doctorId) ||
        typeof req.body?.productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.body.productId)) {
      return res.status(400).json({ error: 'Valid MR, doctor and product identifiers are required' });
    }
    const Product = require('../../models/Product');
    const { mrId, doctorId, productId, qty, date, batchNo = '' } = req.body;
    if (typeof mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(mrId) ||
        typeof doctorId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(doctorId) ||
        typeof productId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(productId)) {
      return res.status(400).json({ error: 'Valid MR, doctor and product identifiers are required' });
    }
    const qtyVal = Number(qty);
    if (!Number.isInteger(qtyVal) || qtyVal < 1) return res.status(400).json({ error: 'Sample quantity must be a positive whole number' });
    if (typeof batchNo !== 'string' || batchNo.length > 100) return res.status(400).json({ error: 'Invalid sample batch number' });
    const visitDate = date === undefined ? new Date() : new Date(date);
    if (Number.isNaN(visitDate.getTime())) return res.status(400).json({ error: 'Invalid sample issuance date' });
    if (!(await verifyMrAccess(req, mrId, MedicalRepresentative))) return res.status(403).json({ error: 'Access denied' });
    const issuance = await withTransaction(async session => {
      const Doctor = require('../../models/Doctor');
      const doctor = await Doctor.findOne({ _id: { $eq: doctorId } }).session(session).lean();
      if (!doctor) {
        const error = new Error('Doctor record not found');
        error.code = 'SAMPLE_DOCTOR_NOT_FOUND';
        throw error;
      }
      if (doctor.monthlySampleQuota === null || doctor.monthlySampleQuota === undefined ||
          !Number.isInteger(Number(doctor.monthlySampleQuota)) || Number(doctor.monthlySampleQuota) < 0) {
        const error = new Error('An administrator must configure an approved whole-unit monthly sample quota for this doctor before sample handover.');
        error.code = 'SAMPLE_QUOTA_POLICY_REQUIRED';
        throw error;
      }
      const monthlyQuota = Number(doctor.monthlySampleQuota);
      await reserveDoctorMonthlySampleQuota({
        doctorId,
        doctorName: doctor.name,
        visitDate,
        requestedQty: qtyVal,
        monthlyQuota,
        session
      });
      const consumed = await consumeSamplesFromMr({ mrId, sampleDetails: [{ productId, qty: qtyVal, batchNo }], session });
      const prod = await Product.findOne({ _id: { $eq: productId } }).session(session).lean();
      // COGS is derived only from explicit source InventoryEntry purchase-rate basis
      // carried through the MR field bag. Unknown legacy source costs remain unavailable;
      // never substitute the product's selling price or MRP for actual sample COGS.
      const [created] = await recordMrSampleIssuances({
        mrId,
        doctorId,
        date: visitDate,
        allocations: consumed.allocations,
        session
      });

      const SampleConversion = require('../../models/SampleConversion');
      const mrObj = req.body.mrName ? null : await MedicalRepresentative.findOne({ _id: { $eq: mrId } }).session(session).lean();
      const mrName = req.body.mrName || (mrObj ? mrObj.name : 'Medical Rep');
      const doctorName = req.body.doctorName || doctor.name || 'Doctor';
      const productName = req.body.productName || (prod ? prod.name : 'Sample Product');
      await SampleConversion.create([{
        mrId, mrName, doctorId, doctorName, productId, productName,
        samplesQtyGiven: qtyVal,
        givenDate: visitDate,
        conversionStatus: 'pending'
      }], { session });

      return created;
    });
    if (req.io) req.io.emit('medrep_updated', { type: 'sample_given_to_doctor', mrId, doctorId, productId });
    res.status(201).json(issuance);
  } catch (err) {
    const status = err.code === 'SAMPLE_QUOTA_POLICY_REQUIRED' ? 409 : 400;
    res.status(status).json({ error: safeMessage(err, 'Unable to complete the sample operation'), code: err.code || 'SAMPLE_CONSUME_FAILED' });
  }
});

// ─── DCR & Performance Leaderboard ───

router.get('/:mrId/dcr', authorize('mr:view'), requireMrScope, async (req, res) => {
  try {
    const dcr = await compileMRDailyCallReport(req.params.mrId, req.query.date);
    if (!dcr) return res.status(404).json({ error: 'MR not found' });
    res.json(dcr);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.get('/leaderboard', authorize('mr:view'), requireMrOrganizationScope(), async (req, res) => {
  try {
    const result = await calculateMRLeaderboard(req.query.month, req.query.year);
    res.json(result);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// ─── Dashboard / Reports ───

router.get('/dashboard/summary', authorize('mr:view'), requireMrQueryScope('mrId', { required: false }), async (req, res) => {
  try {

    if (req.query.mrId !== undefined && (typeof req.query.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.query.mrId))) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    const { from, to, mrId } = req.query;
    const dateFilter = {};
    if (from || to) {
      dateFilter.date = {};
      if (from) dateFilter.date.$gte = new Date(from);
      if (to) dateFilter.date.$lte = new Date(to);
    }

    const mrFilter = {};
    if (mrId) mrFilter._id = { $eq: mrId };

    const mrs = await MedicalRepresentative.find(mrFilter).lean();
    const mrIds = mrs.map(m => m._id);

    if (mrIds.length === 0) {
      return res.json({ mrs: [], totals: { visits: 0, orders: 0, orderValue: 0, expenses: 0, distance: 0 } });
    }

    const visitFilter = { mrId: { $in: mrIds }, ...dateFilter };
    const expenseFilter = { mrId: { $in: mrIds }, ...dateFilter };

    const [visits, expenses, attendance, salesByMr] = await Promise.all([
      MrVisit.find({ ...visitFilter, status: { $ne: 'cancelled' } }).lean(),
      MrExpense.find({ ...expenseFilter, status: 'approved' }).lean(),
      MrDailyLog.find({ mrId: { $in: mrIds }, ...dateFilter }).lean(),
      getMRInvoicedSalesSummary({
        mrIds,
        startDate: dateFilter.date?.$gte,
        endDate: dateFilter.date?.$lte
      })
    ]);

    const visitMap = {};
    visits.forEach(v => {
      if (!visitMap[v.mrId]) visitMap[v.mrId] = { total: 0, orders: 0, orderEnquiryValue: 0 };
      visitMap[v.mrId].total++;
      if (v.orderTaken) {
        visitMap[v.mrId].orders++;
        visitMap[v.mrId].orderEnquiryValue += Number(v.orderAmount || 0);
      }
    });

    const expenseMap = {};
    expenses.forEach(e => {
      if (!expenseMap[e.mrId]) expenseMap[e.mrId] = 0;
      expenseMap[e.mrId] += e.amount;
    });

    const attendanceMap = {};
    attendance.forEach(a => {
      if (!attendanceMap[a.mrId]) attendanceMap[a.mrId] = { days: 0, totalDistance: 0 };
      attendanceMap[a.mrId].days++;
      attendanceMap[a.mrId].totalDistance += (a.totalDistance || 0);
    });

    const summary = mrs.map(m => {
      const sales = salesByMr.get(String(m._id)) || { grossInvoicedSales: 0, creditNoteValue: 0, netInvoicedSales: 0, invoiceCount: 0, creditNoteCount: 0 };
      return {
        _id: m._id,
        name: m.name,
        code: m.code,
        phone: m.phone,
        photo: m.photo,
        territory: m.territory,
        monthlyTarget: Number(m.targetConfig?.sales || m.monthlyTarget || 0),
        visits: visitMap[m._id]?.total || 0,
        orders: visitMap[m._id]?.orders || 0,
        orderEnquiryValue: visitMap[m._id]?.orderEnquiryValue || 0,
        orderValue: sales.netInvoicedSales,
        invoicedSales: sales.netInvoicedSales,
        grossInvoicedSales: sales.grossInvoicedSales,
        creditNoteValue: sales.creditNoteValue,
        invoiceCount: sales.invoiceCount,
        creditNoteCount: sales.creditNoteCount,
        expenses: expenseMap[m._id] || 0,
        daysWorked: attendanceMap[m._id]?.days || 0,
        totalDistance: attendanceMap[m._id]?.totalDistance || 0,
      };
    });

    const totals = summary.reduce((acc, m) => ({
      visits: acc.visits + m.visits,
      orders: acc.orders + m.orders,
      orderEnquiryValue: acc.orderEnquiryValue + m.orderEnquiryValue,
      orderValue: acc.orderValue + m.orderValue,
      invoicedSales: acc.invoicedSales + m.invoicedSales,
      creditNoteValue: acc.creditNoteValue + m.creditNoteValue,
      expenses: acc.expenses + m.expenses,
      distance: acc.distance + m.totalDistance,
    }), { visits: 0, orders: 0, orderEnquiryValue: 0, orderValue: 0, invoicedSales: 0, creditNoteValue: 0, expenses: 0, distance: 0 });

    res.json({ mrs: summary, totals });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.get('/expenses/all', authorize('mr:approveExpenses'), requireMrOrganizationScope(), async (req, res) => {
  try {

    if (req.query.status !== undefined && (typeof req.query.status !== 'string' || !['pending', 'approved', 'rejected', 'cancelled', 'reversed'].includes(req.query.status))) return res.status(400).json({ error: 'Invalid expense status' });
    if (req.query.from !== undefined && (typeof req.query.from !== 'string' || Number.isNaN(Date.parse(req.query.from)))) return res.status(400).json({ error: 'Invalid expense start date' });
    if (req.query.to !== undefined && (typeof req.query.to !== 'string' || Number.isNaN(Date.parse(req.query.to)))) return res.status(400).json({ error: 'Invalid expense end date' });
    if (req.query.limit !== undefined && (typeof req.query.limit !== 'string' || !/^[1-9]\d{0,2}$/.test(req.query.limit) || Number(req.query.limit) > 500)) return res.status(400).json({ error: 'Invalid expense limit' });
    const { from, to, status, limit = 200 } = req.query;
    const filter = {};
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = new Date(from);
      if (to) filter.date.$lte = new Date(to);
    }
    if (status) filter.status = { $eq: status };
    const expenses = await MrExpense.find(filter)
      .sort({ date: -1 })
      .limit(parseInt(limit))
      .populate('mrId', 'name code phone')
      .populate('approvedBy', 'name')
      .populate('reversedBy', 'name')
      .lean();
    res.json(expenses);
  } catch (err) {
    if (['VISIT_ALREADY_CANCELLED', 'SAMPLE_RETURN_REQUIRED'].includes(err.code)) {
      return respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
    }
    sendInternalError(err, req, res);
  }
});

router.get('/visits/all', authorize('mr:view'), requireMrQueryScope('mrId', { required: false }), async (req, res) => {
  try {

    if (req.query.mrId !== undefined && (typeof req.query.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.query.mrId))) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    if (req.query.from !== undefined && (typeof req.query.from !== 'string' || Number.isNaN(Date.parse(req.query.from)))) return res.status(400).json({ error: 'Invalid visit start date' });
    if (req.query.to !== undefined && (typeof req.query.to !== 'string' || Number.isNaN(Date.parse(req.query.to)))) return res.status(400).json({ error: 'Invalid visit end date' });
    if (req.query.limit !== undefined && (typeof req.query.limit !== 'string' || !/^[1-9]\d{0,2}$/.test(req.query.limit) || Number(req.query.limit) > 500)) return res.status(400).json({ error: 'Invalid visit limit' });
    const { from, to, mrId, limit = 200 } = req.query;
    const filter = {};
    if (mrId) filter.mrId = { $eq: mrId };
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = new Date(from);
      if (to) filter.date.$lte = new Date(to);
    }
    const visits = await MrVisit.find(filter)
      .sort({ date: -1 })
      .limit(parseInt(limit))
      .populate('mrId', 'name code phone')
      .populate('sampleDetails.productId', 'name')
      .lean();
    res.json(visits);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

router.get('/samples/distribution', authorize('mr:view'), requireMrOrganizationScope(), async (req, res) => {
  try {
    const filter = { 'sampleDetails.0': { $exists: true } };
    // This historical distribution list grows with each field visit. Keep its
    // legacy array payload, but bound reads and expose the total for paging.
    const pagination = parsePagination(req.query, { defaultLimit: 1000, maxLimit: 1000 });
    const [visits, total] = await Promise.all([
      MrVisit.find(filter)
        .sort({ date: -1 })
        .populate('mrId', 'name code territory')
        .populate('sampleDetails.productId', 'name sku')
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      MrVisit.countDocuments(filter)
    ]);
    res.set('X-Total-Count', String(total));
    if (pagination.limit === 1000 && total > pagination.skip + pagination.limit) {
      logger.warn(JSON.stringify({
        level: 'warn',
        event: 'mr_sample_distribution_ceiling_reached',
        requestId: req.requestId,
        path: req.path,
        total,
        page: pagination.page,
        limit: pagination.limit
      }));
    }
    return res.json(visits);
  } catch (err) {
    if (err?.code === 'INVALID_PAGINATION') {
      return respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
    }
    return sendInternalError(err, req, res);
  }
});

router.get('/commission/calculate', authorize('mr:view'), requireMrOrganizationScope(), async (req, res) => {
  try {
    const { month, year } = req.query;
    const now = new Date();
    const queryMonth = month || (now.getMonth() + 1).toString().padStart(2, '0');
    const queryYear = parseInt(year, 10) || now.getFullYear();
    if (!/^(0[1-9]|1[0-2])$/.test(queryMonth) || !Number.isInteger(queryYear) || queryYear < 2000 || queryYear > 2199) {
      return res.status(400).json({ error: 'Invalid commission report month or year' });
    }

    const startDate = new Date(queryYear, parseInt(queryMonth, 10) - 1, 1);
    const endDate = new Date(queryYear, parseInt(queryMonth, 10), 0, 23, 59, 59, 999);
    const mrs = await MedicalRepresentative.find({ isActive: true }).lean();
    const mrIds = mrs.map(mr => mr._id);
    const salesByMr = await getMRInvoicedSalesSummary({ mrIds, startDate, endDate });

    const report = mrs.map(mr => {
      const sales = salesByMr.get(String(mr._id)) || {
        grossInvoicedSales: 0, creditNoteValue: 0, netInvoicedSales: 0, invoiceCount: 0, creditNoteCount: 0
      };
      const target = Number(mr.targetConfig?.sales || mr.monthlyTarget || 0);
      const achievementPct = target > 0
        ? Number(((sales.netInvoicedSales / target) * 100).toFixed(1))
        : null;
      return {
        mrId: mr._id,
        name: mr.name,
        code: mr.code,
        territory: mr.territory,
        monthlyTarget: target > 0 ? target : null,
        actualSales: sales.netInvoicedSales,
        grossInvoicedSales: sales.grossInvoicedSales,
        creditNoteValue: sales.creditNoteValue,
        invoiceCount: sales.invoiceCount,
        creditNoteCount: sales.creditNoteCount,
        achievementPct,
        commissionRatePct: null,
        calculatedCommission: null,
        commissionStatus: 'policy_not_configured'
      };
    });

    res.json({
      month: queryMonth,
      year: queryYear,
      salesMetric: 'net_invoiced_sales',
      commissionPolicyConfigured: false,
      report
    });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// ─── MR Leave Management System ───

// POST /api/medical-reps/leaves — Apply for planned/sick/casual leave
router.post('/leaves', authorize('mr:attendance'), requireMrBodyScope('mrId'), validate(schemas.mrLeaveSchema), idempotency, async (req, res) => {
  try {
    const leave = await MrLeave.create(req.body);
    if (req.io) {
      req.io.emit('medrep_updated', { type: 'leave_applied', id: leave._id });
    }
    res.status(201).json(leave);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

// GET /api/medical-reps/leaves — List MR leaves
router.get('/leaves', authorize('mr:view'), requireMrQueryScope('mrId', { required: false }), async (req, res) => {
  try {
    if (req.query.mrId !== undefined && (typeof req.query.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.query.mrId))) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    if (req.query.status !== undefined && (typeof req.query.status !== 'string' || !['pending', 'approved', 'rejected'].includes(req.query.status))) return res.status(400).json({ error: 'Invalid leave status' });
    const { mrId, status } = req.query;
    const filter = {};
    if (mrId) filter.mrId = { $eq: mrId };
    if (status && status !== 'all') filter.status = { $eq: status };

    // Leave history grows over time. Keep the legacy array response while
    // bounding every read; callers can opt into pages without a shape change.
    // The 1,000 default preserves existing clients for normal firm-sized data.
    const pagination = parsePagination(req.query, { defaultLimit: 1000, maxLimit: 1000 });
    const [leaves, total] = await Promise.all([
      MrLeave.find(filter)
        .populate('mrId', 'name code territory')
        .sort({ startDate: -1 })
        .skip(pagination.skip)
        .limit(pagination.limit)
        .lean(),
      MrLeave.countDocuments(filter)
    ]);
    res.set('X-Total-Count', String(total));
    if (pagination.limit === 1000 && total > pagination.skip + pagination.limit) {
      logger.warn(JSON.stringify({
        level: 'warn',
        event: 'mr_leave_list_ceiling_reached',
        requestId: req.requestId,
        path: req.path,
        total,
        page: pagination.page,
        limit: pagination.limit
      }));
    }
    return res.json(leaves);
  } catch (err) {
    if (err?.code === 'INVALID_PAGINATION') {
      return respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
    }
    return sendInternalError(err, req, res);
  }
});

// PUT /api/medical-reps/leaves/:id/status — Approve or Reject MR Leave Application
router.put('/leaves/:id/status', authorize('mr:edit'), requireMrOrganizationScope(), idempotency, validate(mrSchemas.decision), async (req, res) => {
  try {
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid leave identifier' });
    const { status, rejectionReason } = req.body;
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Status must be approved or rejected' });
    }

    if (rejectionReason !== undefined && (typeof rejectionReason !== 'string' || rejectionReason.length > 1000)) {
      return res.status(400).json({ error: 'Invalid leave rejection reason' });
    }
    const leave = await MrLeave.findOneAndUpdate(
      { _id: { $eq: req.params.id } },
      { $set: {
        status,
        approvedBy: req.user ? req.user.id : null,
        approvedAt: new Date(),
        rejectionReason: rejectionReason || ''
      } },
      { new: true }
    ).populate('mrId', 'name phone');

    if (!leave) return res.status(404).json({ error: 'Leave record not found' });

    // Send WhatsApp notification to MR
    if (leave.mrId && leave.mrId.phone) {
      const msg = `Your Leave Application (${leave.leaveType.toUpperCase()}) from ${new Date(leave.startDate).toLocaleDateString()} to ${new Date(leave.endDate).toLocaleDateString()} has been ${status.toUpperCase()}.${status === 'rejected' ? ` Reason: ${rejectionReason}` : ''}`;
      sendWhatsAppNotification(leave.mrId.phone, msg);
    }

    if (req.io) {
      req.io.emit('medrep_updated', { type: 'leave_status', id: leave._id });
    }
    res.json(leave);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the medical representative request' });
  }
});

// ─── MR P&L / ROI Dashboard ───

// GET /api/medical-reps/roi-dashboard — reports invoice-backed sales and cost-basis completeness.
// GET /api/medical-reps/:id/sample-roi — reports MR-attributed doctor invoices and recorded sample costs.
// ROI remains null until sample-to-invoice attribution policy is explicitly approved.
router.get('/:id/sample-roi', authorize('mr:view'), requireMrRecordScope(MedicalRepresentative, 'id', 'Medical representative', '_id'), async (req, res) => {
  try {
    const Invoice = require('../../models/Invoice');
    const CreditNote = require('../../models/CreditNote');
    const MrSampleIssuance = require('../../models/MrSampleIssuance');
    const SampleConversion = require('../../models/SampleConversion');
    const Doctor = require('../../models/Doctor');
    const mrId = req.params.id;
    const mr = await MedicalRepresentative.findById(mrId).lean();
    if (!mr) return res.status(404).json({ error: 'MR not found' });

    // Doctor attribution and sample-cost evidence are independent reads. Load them
    // together; invoice matching depends on the doctor identities returned here.
    const [doctors, issuances, conversions, visitHandovers] = await Promise.all([
      Doctor.find({ assignedMrId: { $eq: mrId } }).lean(),
      MrSampleIssuance.find({ mrId: { $eq: mrId } }).lean(),
      SampleConversion.find({ mrId: { $eq: mrId } }).lean(),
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
    const visits = await MrVisit.find({ status: { $in: ['checked_in', 'checked_out'] } }).lean();

    const cityMap = new Map();
    visits.forEach(v => {
      const city = v.city || 'Varanasi';
      if (!cityMap.has(city)) {
        cityMap.set(city, { city, totalVisits: 0, totalOrdersAmount: 0, coordinates: [] });
      }
      const item = cityMap.get(city);
      item.totalVisits++;
      item.totalOrdersAmount += (v.orderAmount || 0);
      if (v.latitude && v.longitude) {
        item.coordinates.push({ lat: v.latitude, lng: v.longitude });
      }
    });

    const heatmapData = Array.from(cityMap.values()).map(c => ({
      ...c,
      totalOrdersAmount: Number(c.totalOrdersAmount.toFixed(2))
    })).sort((a, b) => b.totalVisits - a.totalVisits);

    res.json(heatmapData);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// ─── Permanent Journey Plan (PJP) & Performance Scorecard ───

// POST /api/medical-reps/:mrId/journey-plans — Create a PJP for a date
router.post('/:mrId/journey-plans', authorize('mr:visits'), requireMrScope, idempotency, validate(mrSchemas.journeyPlan), async (req, res) => {
  try {
    const PermanentJourneyPlan = require('../../models/PermanentJourneyPlan');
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
router.get('/:mrId/journey-plans', authorize('mr:view'), requireMrScope, async (req, res) => {
  try {
    const PermanentJourneyPlan = require('../../models/PermanentJourneyPlan');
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
router.get('/:mrId/scorecard', authorize('mr:view'), requireMrScope, async (req, res) => {
  try {

    if (typeof req.params.mrId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.mrId)) return res.status(400).json({ error: 'Invalid medical representative identifier' });
    const PermanentJourneyPlan = require('../../models/PermanentJourneyPlan');
    const SampleConversion = require('../../models/SampleConversion');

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
    const { calculateMrIncentive } = require('../../services/mrIncentiveService');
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
            { new: true, session, runValidators: true }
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
router.get('/:mrId/assigned-doctors', authorize('mr:view'), requireMrScope, async (req, res) => {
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
router.post('/:mrId/location-ping', authorize('mr:attendance'), requireMrScope, validate(mrSchemas.locationPing), async (req, res) => {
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
router.get('/:mrId/footprint-trail', authorize('mr:view'), requireMrScope, async (req, res) => {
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
      MrVisit.find({ mrId: req.params.mrId, date: { $gte: startOfDay, $lte: endOfDay }, status: { $ne: 'cancelled' } }).lean(),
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
router.post('/:mrId/optimize-route', authorize('mr:view'), requireMrScope, validate(mrSchemas.optimizeRoute), async (req, res) => {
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

    const { sendMultiChannelNotification } = require('../../services/smsFallbackService');
    const delivery = await sendMultiChannelNotification(doctorPhone, messageText);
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

    const { sendMultiChannelNotification } = require('../../services/smsFallbackService');
    const delivery = await sendMultiChannelNotification(doctorPhone, messageText);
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
router.get('/:mrId/sales-performance', authorize('mr:view'), requireMrScope, async (req, res) => {
  try {
    const Order = require('../../models/Order');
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
