const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const LineClearance = require('../../models/LineClearance');
const BatchProduction = require('../../models/BatchProduction');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');
const { LIST_CAP } = require('../../utils/queryLimits');

const lineClearanceSchemas = {
  create: z.object({
    batchId: z.string().optional(),
    phase: z.string().optional(),
    previousBatchNo: z.string().optional(),
    checklist: z.unknown().optional(),
    notes: z.string().optional(),
  }).passthrough(),
};

const router = express.Router();
const PHASES = ['manufacturing', 'filling', 'packing'];
const CHECKS = ['equipmentCleaned', 'previousMaterialsRemoved', 'previousLabelsDocumentsRemoved', 'areaVisuallyInspected'];

router.get('/', authorize('quality:view'), async (req, res) => {
  try {
    const filter = {};
    if (req.query.batchId !== undefined) {
      if (typeof req.query.batchId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.query.batchId)) return res.status(400).json({ error: 'Invalid batchId' });
      filter.batchId = { $eq: new mongoose.Types.ObjectId(req.query.batchId) };
    }
    if (req.query.phase !== undefined) {
      if (typeof req.query.phase !== 'string' || !PHASES.includes(req.query.phase)) return res.status(400).json({ error: 'Invalid line-clearance phase' });
      filter.phase = { $eq: req.query.phase };
    }
    res.json(await LineClearance.find(filter).sort({ clearedAt: -1 }).limit(LIST_CAP).lean());
  } catch (error) { sendInternalError(error, req, res); }
});

router.post('/', authorize('quality:create'), idempotency, validate(lineClearanceSchemas.create), async (req, res) => {
  try {
    const { batchId, phase, previousBatchNo = '', checklist = {}, notes = '' } = req.body;
    if (typeof batchId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(batchId)) return res.status(400).json({ error: 'A valid batchId is required' });
    if (typeof phase !== 'string' || !PHASES.includes(phase)) return res.status(400).json({ error: 'A valid phase (manufacturing, filling, packing) is required' });
    if (typeof notes !== 'string' || notes.length > 2000) return res.status(400).json({ error: 'Notes must be 2,000 characters or fewer' });
    if (typeof previousBatchNo !== 'string' || previousBatchNo.length > 120) return res.status(400).json({ error: 'previousBatchNo must be 120 characters or fewer' });
    const batch = await BatchProduction.findById(new mongoose.Types.ObjectId(batchId)).select('_id manufacturingUnitId');
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });
    if (!req.user?.id) return res.status(403).json({ error: 'Authenticated quality officer identity is required' });
    const normalizedChecklist = Object.fromEntries(CHECKS.map(key => [key, checklist[key] === true]));
    const existing = await LineClearance.findOne({ batchId: { $eq: new mongoose.Types.ObjectId(batchId) }, phase: { $eq: phase } });
    if (existing && existing.cleared === true) return res.status(409).json({ error: 'Verified line-clearance records are immutable; create a controlled correction record instead' });
    const record = await LineClearance.findOneAndUpdate(
      { batchId: { $eq: new mongoose.Types.ObjectId(batchId) }, phase: { $eq: phase } },
      { $set: {
        manufacturingUnitId: batch.manufacturingUnitId,
        previousBatchNo: previousBatchNo.trim(),
        checklist: normalizedChecklist,
        notes: notes.trim(),
        cleared: false,
        submittedBy: req.user.id,
        submittedByName: req.user.name || req.user.email || 'Quality Officer',
        submittedAt: new Date(),
        clearedBy: null,
        clearedByName: '',
        clearedAt: null,
        verifiedBy: null,
        verifiedByName: '',
        verifiedAt: null
      } },
      { returnDocument: 'after', upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    if (req.io) req.io.emit('line_clearance_updated', { batchId, phase, cleared: false });
    res.status(201).json(record);
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'A line clearance record already exists for this batch and phase', code: 'LINE_CLEARANCE_CONFLICT' });
    respondWithError(res, error, req, { message: 'Unable to complete the line clearance request' });
  }
});

router.patch('/:id/verify', authorize('quality:approve'), idempotency, async (req, res) => {
  try {
    if (!req.user?.id || !(req.user.name || req.user.email)) return res.status(403).json({ error: 'Authenticated independent clearance reviewer identity is required' });
    if (typeof req.params.id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid line-clearance identifier' });
    const record = await LineClearance.findById(new mongoose.Types.ObjectId(req.params.id));
    if (!record) return res.status(404).json({ error: 'Line-clearance record not found' });
    if (record.cleared === true || record.verifiedAt) return res.status(409).json({ error: 'Line-clearance record has already been verified and is immutable' });
    if (!record.submittedBy || String(record.submittedBy) === String(req.user.id)) return res.status(409).json({ error: 'The line-clearance submitter cannot verify their own checklist' });
    if (!CHECKS.every(key => record.checklist && record.checklist[key] === true)) return res.status(409).json({ error: 'All line-clearance checklist items must be completed before independent verification' });
    record.cleared = true;
    record.clearedBy = req.user.id;
    record.clearedByName = req.user.name || req.user.email;
    record.clearedAt = new Date();
    record.verifiedBy = req.user.id;
    record.verifiedByName = req.user.name || req.user.email;
    record.verifiedAt = new Date();
    await record.save();
    if (req.io) req.io.emit('line_clearance_updated', { batchId: record.batchId, phase: record.phase, cleared: true });
    res.json(record);
  } catch (error) { respondWithError(res, error, req, { message: 'Unable to complete the line clearance request' }); }
});

module.exports = router;
