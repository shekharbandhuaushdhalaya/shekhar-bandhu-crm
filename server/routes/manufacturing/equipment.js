const express = require('express');
const { z } = require('zod');
const Equipment = require('../../models/Equipment');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const { hasCurrentVerifiedCalibration } = require('../../services/equipmentCalibrationEvidence');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');

const numeric = z.union([z.number(), z.string()]);
const equipmentSchemas = {
  update: z.object({
    name: z.string().optional(),
    category: z.string().optional(),
    manufacturingUnitId: z.string().optional(),
    notes: z.string().optional(),
    calibrationFrequencyDays: numeric.optional(),
  }).passthrough(),
  calibrate: z.object({
    certificateNo: z.union([z.string(), z.number()]).optional(),
    certificateRef: z.string().optional(),
    calibratedOn: z.union([z.string(), z.number()]).optional(),
    nextCalibrationDue: z.union([z.string(), z.number()]).optional(),
    notes: z.string().optional(),
  }).passthrough(),
  calibrationVerify: z.object({ status: z.string().optional(), notes: z.string().optional() }).passthrough().default({}),
  maintenance: z.object({ type: z.string().optional(), details: z.string().optional(), cost: numeric.optional() }).passthrough(),
  maintenanceComplete: z.object({ notes: z.string().optional() }).passthrough().default({}),
};

const router = express.Router();

// GET /api/manufacturing/equipment — List equipment and evidence-based calibration status.
router.get('/', authorize('manufacturing:view'), async (req, res) => {
  try {
    const allowedKeys = new Set(['category', 'status', 'manufacturingUnitId', 'page', 'limit']);
    const unsupportedKey = Object.keys(req.query).find(key => !allowedKeys.has(key));
    if (unsupportedKey) return res.status(400).json({ error: `Unsupported equipment filter: ${unsupportedKey}`, code: 'INVALID_EQUIPMENT_FILTER' });
    const { category, status, manufacturingUnitId } = req.query;
    const filter = {};
    if (category !== undefined) {
      if (typeof category !== 'string' || !['mixer', 'drier', 'pulverizer', 'tableting', 'filling', 'packaging', 'qc_instrument', 'other'].includes(category)) {
        return res.status(400).json({ error: 'Invalid equipment category filter', code: 'INVALID_EQUIPMENT_CATEGORY' });
      }
      filter.category = category;
    }
    if (status !== undefined && status !== 'all') {
      if (typeof status !== 'string' || !['active', 'under_maintenance', 'calibration_due', 'decommissioned'].includes(status)) {
        return res.status(400).json({ error: 'Invalid equipment status filter', code: 'INVALID_EQUIPMENT_STATUS' });
      }
      filter.status = status;
    }
    if (manufacturingUnitId !== undefined) {
      if (typeof manufacturingUnitId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(manufacturingUnitId) || !require('mongoose').Types.ObjectId.isValid(manufacturingUnitId)) {
        return res.status(400).json({ error: 'Invalid manufacturingUnitId filter', code: 'INVALID_EQUIPMENT_UNIT' });
      }
      filter.manufacturingUnitId = manufacturingUnitId;
    }
    const paginated = req.query.page !== undefined || req.query.limit !== undefined;
    let page = 1, limit = 50;
    if (paginated) {
      const pageValue = req.query.page === undefined ? '1' : req.query.page;
      const limitValue = req.query.limit === undefined ? '50' : req.query.limit;
      if (typeof pageValue !== 'string' || !/^[1-9]\d*$/.test(pageValue) ||
          typeof limitValue !== 'string' || !/^[1-9]\d*$/.test(limitValue) ||
          !Number.isSafeInteger(Number(pageValue)) || !Number.isSafeInteger(Number(limitValue)) || Number(limitValue) > 100) {
        return res.status(400).json({ error: 'page and limit must be positive integers; limit cannot exceed 100', code: 'INVALID_EQUIPMENT_PAGINATION' });
      }
      page = Number(pageValue); limit = Number(limitValue);
    }
    let query = Equipment.find(filter).populate('manufacturingUnitId', 'name').sort({ code: 1 });
    if (!paginated) {
      const items = await query.lean();
      return res.json(items.map(item => ({ ...item, isCalibrationDue: !hasCurrentVerifiedCalibration(item) })));
    }
    const [items, total] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      Equipment.countDocuments(filter)
    ]);
    res.json({ items: items.map(item => ({ ...item, isCalibrationDue: !hasCurrentVerifiedCalibration(item) })), total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) { sendInternalError(err, req, res); }
});

router.post('/', authorize('manufacturing:create'), validate(schemas.equipmentSchema), idempotency, async (req, res) => {
  try {
    const item = await Equipment.create({ ...req.body, status: 'calibration_due', calibrationDueDate: null, calibrationLogs: [] });
    if (req.io) req.io.emit('equipment_updated', { type: 'created', id: item._id });
    res.status(201).json(item);
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the equipment request' }); }
});

router.put('/:id', authorize('manufacturing:edit'), idempotency, validate(equipmentSchemas.update), async (req, res) => {
  try {
    if (['calibrationDueDate', 'calibrationLogs', 'status'].some(key => Object.prototype.hasOwnProperty.call(req.body, key))) {
      return res.status(400).json({ error: 'Equipment status and calibration evidence can only be changed through controlled workflows' });
    }
    const item = await Equipment.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Equipment not found' });
    for (const key of ['name', 'category', 'manufacturingUnitId', 'notes', 'calibrationFrequencyDays']) if (req.body[key] !== undefined) item[key] = req.body[key];
    await item.save();
    if (req.io) req.io.emit('equipment_updated', { type: 'updated', id: item._id });
    res.json(item);
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the equipment request' }); }
});

// Record calibration evidence; equipment remains unavailable pending independent verification.
router.post('/:id/calibrate', authorize('manufacturing:edit'), idempotency, validate(equipmentSchemas.calibrate), async (req, res) => {
  try {
    const { certificateNo, certificateRef, calibratedOn, nextCalibrationDue, notes } = req.body;
    if (!req.user || !req.user.id || !req.user.name) return res.status(401).json({ error: 'Authenticated calibration recorder identity is required' });
    if (!certificateNo || !String(certificateNo).trim() || !certificateRef || !String(certificateRef).trim() || !calibratedOn || !nextCalibrationDue) {
      return res.status(400).json({ error: 'Certificate number, certificate evidence reference, calibration date and next due date are required' });
    }
    if (String(certificateNo).trim().length > 120 || String(certificateRef).trim().length > 500 || String(notes || '').length > 2000) {
      return res.status(400).json({ error: 'Certificate number, evidence reference or notes exceed the permitted length' });
    }
    const calibrationDate = new Date(calibratedOn), nextDue = new Date(nextCalibrationDue), now = new Date();
    if (Number.isNaN(calibrationDate.getTime()) || Number.isNaN(nextDue.getTime()) || calibrationDate > now || nextDue <= now || nextDue <= calibrationDate) {
      return res.status(400).json({ error: 'Calibration dates must be valid; calibration cannot be future-dated and next due must be in the future' });
    }
    const item = await Equipment.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Equipment not found' });
    if (item.status === 'decommissioned') return res.status(400).json({ error: 'Decommissioned equipment cannot be calibrated or reactivated' });
    // Calibration evidence must not erase an independent maintenance lockout.
    if (item.status !== 'under_maintenance') item.status = 'calibration_due';
    item.calibrationDueDate = null;
    item.calibrationLogs.unshift({
      calibratedOn: calibrationDate, calibratedBy: req.user.name, calibratedByUser: req.user.id,
      nextDue, certificateNo: String(certificateNo).trim(), certificateRef: String(certificateRef).trim(),
      status: 'pending_verification', notes: notes || ''
    });
    await item.save();
    if (req.io) req.io.emit('equipment_updated', { type: 'calibration_submitted', id: item._id });
    res.status(201).json(item);
  } catch (err) {
    if (err && err.name === 'VersionError') return res.status(409).json({ error: 'Equipment changed during calibration submission; reload and retry', code: 'EQUIPMENT_CONCURRENT_UPDATE' });
    respondWithError(res, err, req, { message: 'Unable to complete the equipment request' });
  }
});

// Independent reviewer verifies the recorded certificate reference before equipment activation.
router.patch('/:id/calibrations/:index/verify', authorize('manufacturing:edit'), idempotency, validate(equipmentSchemas.calibrationVerify), async (req, res) => {
  try {
    if (!req.user || !req.user.id || !req.user.name) return res.status(401).json({ error: 'Authenticated calibration reviewer identity is required' });
    const item = await Equipment.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Equipment not found' });
    const index = Number(req.params.index);
    const log = Number.isInteger(index) && index >= 0 ? item.calibrationLogs[index] : null;
    if (!log) return res.status(404).json({ error: 'Calibration record not found' });
    if (String(log.calibratedByUser) === String(req.user.id)) return res.status(400).json({ error: 'Independent calibration review is required' });
    if (log.status !== 'pending_verification') return res.status(400).json({ error: 'Only pending calibration evidence can be verified' });
    const now = new Date();
    if (!log.certificateNo || !log.certificateRef || !log.calibratedOn || new Date(log.calibratedOn) > now ||
        !log.nextDue || new Date(log.nextDue) <= now) return res.status(400).json({ error: 'Calibration evidence or validity dates are incomplete or invalid' });
    const disposition = req.body.status || 'verified';
    if (!['verified', 'rejected'].includes(disposition)) return res.status(400).json({ error: 'Reviewer disposition must be verified or rejected' });
    log.status = disposition;
    log.verifiedBy = req.user.id;
    log.verifiedByName = req.user.name;
    log.verifiedAt = now;
    if (String(req.body.notes || '').length > 2000) return res.status(400).json({ error: 'Calibration verification notes must not exceed 2000 characters' });
    log.verificationNotes = String(req.body.notes || '').trim();
    // A valid calibration does not mean maintenance is complete; keep that lockout.
    if (disposition === 'verified') {
      if (item.status !== 'under_maintenance') item.status = 'active';
      item.calibrationDueDate = log.nextDue;
    } else {
      if (item.status !== 'under_maintenance') item.status = 'calibration_due';
      item.calibrationDueDate = null;
    }
    await item.save();
    if (req.io) req.io.emit('equipment_updated', { type: 'calibration_reviewed', id: item._id });
    res.json(item);
  } catch (err) {
    if (err && err.name === 'VersionError') return res.status(409).json({ error: 'Equipment changed during calibration review; reload and retry', code: 'EQUIPMENT_CONCURRENT_UPDATE' });
    respondWithError(res, err, req, { message: 'Unable to complete the equipment request' });
  }
});

router.post('/:id/maintenance', authorize('manufacturing:edit'), idempotency, validate(equipmentSchemas.maintenance), async (req, res) => {
  try {
    const { type = 'preventive', details, cost = 0 } = req.body;
    if (!req.user || !req.user.id || !req.user.name) return res.status(401).json({ error: 'Authenticated maintenance recorder identity is required' });
    if (!['preventive', 'breakdown', 'routine'].includes(type)) return res.status(400).json({ error: 'Maintenance type must be preventive, breakdown or routine' });
    if (!details || !String(details).trim() || String(details).length > 2000) return res.status(400).json({ error: 'Maintenance details are required and must not exceed 2000 characters' });
    const maintenanceCost = Number(cost);
    if (!Number.isFinite(maintenanceCost) || maintenanceCost < 0) return res.status(400).json({ error: 'Maintenance cost must be a non-negative finite number' });
    const item = await Equipment.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Equipment not found' });
    item.lastMaintenanceDate = new Date();
    item.maintenanceLogs.unshift({ maintainedOn: new Date(), maintainedBy: req.user.name, maintainedByUser: req.user.id, type, details: String(details).trim(), cost: maintenanceCost, status: 'open' });
    if (item.status === 'active') item.status = 'under_maintenance';
    await item.save();
    if (req.io) req.io.emit('equipment_updated', { type: 'maintained', id: item._id });
    res.json(item);
  } catch (err) { respondWithError(res, err, req, { message: 'Unable to complete the equipment request' }); }
});


// Close a maintenance record with independent review; equipment is released only when all
// maintenance work is closed and current calibration evidence is independently verified.
router.patch('/:id/maintenance/:index/complete', authorize('manufacturing:edit'), idempotency, validate(equipmentSchemas.maintenanceComplete), async (req, res) => {
  try {
    if (!req.user || !req.user.id || !req.user.name) return res.status(401).json({ error: 'Authenticated maintenance reviewer identity is required' });
    const notes = String(req.body.notes || '').trim();
    if (!notes || notes.length > 2000) return res.status(400).json({ error: 'Maintenance completion notes are required and must not exceed 2000 characters' });
    const item = await Equipment.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Equipment not found' });
    if (item.status === 'decommissioned') return res.status(409).json({ error: 'Decommissioned equipment cannot return to service' });
    const index = Number(req.params.index);
    const log = Number.isInteger(index) && index >= 0 ? item.maintenanceLogs[index] : null;
    if (!log) return res.status(404).json({ error: 'Maintenance record not found' });
    if (log.status !== 'open') return res.status(409).json({ error: 'Only open maintenance records can be completed' });
    if (String(log.maintainedByUser) === String(req.user.id)) return res.status(400).json({ error: 'Independent maintenance completion review is required' });

    log.status = 'completed';
    log.completedOn = new Date();
    log.completedBy = req.user.name;
    log.completedByUser = req.user.id;
    log.completionNotes = notes;

    const hasOpenMaintenance = item.maintenanceLogs.some(entry => entry.status === 'open');
    if (!hasOpenMaintenance && item.status === 'under_maintenance') {
      const calibrationSnapshot = item.toObject ? item.toObject() : item;
      const calibrationCurrent = hasCurrentVerifiedCalibration({ ...calibrationSnapshot, status: 'active' });
      item.status = calibrationCurrent ? 'active' : 'calibration_due';
      if (!calibrationCurrent) item.calibrationDueDate = null;
    }
    await item.save();
    if (req.io) req.io.emit('equipment_updated', { type: 'maintenance_completed', id: item._id });
    res.json(item);
  } catch (err) {
    if (err && err.name === 'VersionError') return res.status(409).json({ error: 'Equipment changed during maintenance review; reload and retry', code: 'EQUIPMENT_CONCURRENT_UPDATE' });
    respondWithError(res, err, req, { message: 'Unable to complete the equipment request' });
  }
});

module.exports = router;
