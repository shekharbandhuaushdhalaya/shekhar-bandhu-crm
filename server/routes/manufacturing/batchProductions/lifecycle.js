const express = require('express');
const BatchProduction = require('../../../models/BatchProduction');
const LineClearance = require('../../../models/LineClearance');
const { authorize } = require('../../../middleware/authorize');
const { authorizeAny } = require('../../../middleware/authorize');
const bpSchemas = require('../../../validation/batchProductionSchemas');
const idempotency = require('../../../middleware/requiredIdempotency');
const { respondWithError } = require('../../../utils/httpErrors');
const schemas = require('../../../validation/schemas');
const { validate } = require('../../../middleware/validate');

const stages = require('./lifecycleStages');
const completion = require('./lifecycleCompletion');

const router = express.Router();

// POST /api/batch-productions/:id/line-clearance — Submit checklist for independent verification.
router.post('/:id/line-clearance', authorize('manufacturing:edit'), idempotency, validate(bpSchemas.lineClearance), async (req, res) => {  try {
    const { previousBatchNo, checklist, notes, phase = 'manufacturing' } = req.body;
    const batch = await BatchProduction.findById(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });
    if (batch.releasedBy || ['cancelled', 'rejected'].includes(batch.status)) {
      return res.status(409).json({ error: 'Released, cancelled or rejected batch line-clearance records are immutable' });
    }
    if (!req.user || !req.user.id || !req.user.name) {
      return res.status(401).json({ error: 'Authenticated line-clearance operator identity is required' });
    }
    if (!['manufacturing', 'filling', 'packing'].includes(phase)) {
      return res.status(400).json({ error: 'phase must be manufacturing, filling or packing' });
    }
    if (!checklist || !checklist.equipmentCleaned || !checklist.previousMaterialsRemoved ||
      !checklist.previousLabelsDocumentsRemoved || !checklist.areaVisuallyInspected) {
      return res.status(400).json({ error: 'All 4 line-clearance checklist items must be verified true before submission' });
    }

    if (typeof phase !== 'string' || !['manufacturing', 'filling', 'packing'].includes(phase)) {
      return res.status(400).json({ error: 'Invalid line-clearance phase' });
    }
    const existing = await LineClearance.findOne({ batchId: batch._id, phase: { $eq: phase } });
    if (existing) {
      return res.status(409).json({ error: 'A line-clearance record already exists for this batch phase; do not overwrite the submitted or verified record' });
    }
    const record = await LineClearance.create({
      batchId: batch._id, phase, cleared: false,
      manufacturingUnitId: batch.manufacturingUnitId,
      previousBatchNo: previousBatchNo || '',
      checklist: {
        equipmentCleaned: checklist.equipmentCleaned === true,
        previousMaterialsRemoved: checklist.previousMaterialsRemoved === true,
        previousLabelsDocumentsRemoved: checklist.previousLabelsDocumentsRemoved === true,
        areaVisuallyInspected: checklist.areaVisuallyInspected === true
      },
      notes: String(notes || '').trim(),
      submittedBy: req.user.id, submittedByName: req.user.name, submittedAt: new Date()
    });
    if (req.io) req.io.emit('line_clearance_updated', record);
    res.status(201).json({
      record, status: 'PENDING_INDEPENDENT_VERIFICATION',
      message: 'Line-clearance checklist submitted. Production cannot start until an independent verifier signs it.'
    });
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the production batch request' });
  }
});

// PATCH /api/batch-productions/:id/line-clearance/:clearanceId/verify — Independent line-clearance signoff.
router.patch('/:id/line-clearance/:clearanceId/verify', authorize('manufacturing:complete'), idempotency, async (req, res) => {  try {
    const batch = await BatchProduction.findById(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });
    if (batch.releasedBy) return res.status(409).json({ error: 'Released batch line-clearance records are immutable' });
    if (!req.user || !req.user.id || !req.user.name) {
      return res.status(401).json({ error: 'Authenticated independent line-clearance verifier identity is required' });
    }

    const record = await LineClearance.findById(req.params.clearanceId);
    if (!record || String(record.batchId) !== String(batch._id)) {
      return res.status(404).json({ error: 'Line-clearance record not found for this batch' });
    }
    if (record.cleared || record.verifiedAt) {
      return res.status(409).json({ error: 'Line-clearance record has already been independently verified' });
    }
    if (!record.submittedBy || String(record.submittedBy) === String(req.user.id)) {
      return res.status(409).json({ error: 'The line-clearance operator cannot independently verify their own checklist' });
    }
    const c = record.checklist || {};
    if (!c.equipmentCleaned || !c.previousMaterialsRemoved || !c.previousLabelsDocumentsRemoved || !c.areaVisuallyInspected) {
      return res.status(400).json({ error: 'All four line-clearance checklist items must be true before verification' });
    }
    record.cleared = true;
    record.clearedBy = req.user.id;
    record.clearedByName = req.user.name;
    record.clearedAt = new Date();
    record.verifiedBy = req.user.id;
    record.verifiedByName = req.user.name;
    record.verifiedAt = new Date();
    await record.save();
    if (req.io) req.io.emit('line_clearance_updated', record);
    res.json({ success: true, record, status: 'VERIFIED' });
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the production batch request' });
  }
});

// PATCH /api/batch-productions/:id/approve-bmr — Pre-execution BMR recipe snapshot approval
router.patch('/:id/approve-bmr', authorize('manufacturing:approveBmr'), idempotency, validate(bpSchemas.approveBmr), async (req, res) => {
  try {
    const batch = await BatchProduction.findById(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });
    if (!req.user || !req.user.id || !req.user.name) return res.status(401).json({ error: 'Authenticated BMR approver identity is required' });
    if (batch.status !== 'draft') return res.status(409).json({ error: 'Pre-execution BMR approval is only allowed while the batch remains in draft status' });
    if (!batch.bomSnapshot || !Array.isArray(batch.bomSnapshot.ingredients) || batch.bomSnapshot.ingredients.length === 0) {
      return res.status(409).json({ error: 'A pinned, non-empty batch formula snapshot is required before BMR approval' });
    }

    const PharmacopoeiaEntry = require('../../../models/PharmacopoeiaEntry');
    const RawMaterial = require('../../../models/RawMaterial');
    const { loadBmrPharmacopoeiaReadData } = require('../../../services/bmrPharmacopoeiaReadService');

    // Collect all raw material IDs referenced by batch.
    const rmIds = new Set();
    for (const item of [
      ...(batch.bomSnapshot.ingredients || []),
      ...(Array.isArray(batch.ingredientsConsumed) ? batch.ingredientsConsumed : []),
      ...(Array.isArray(batch.ingredientsReserved) ? batch.ingredientsReserved : [])
    ]) {
      if (item.rawMaterialId) rmIds.add(item.rawMaterialId.toString());
    }

    const rawMaterials = await RawMaterial.find({ _id: { $in: Array.from(rmIds) } }).lean();
    const pharmacopoeiaByMaterialId = await loadBmrPharmacopoeiaReadData({
      rawMaterials,
      PharmacopoeiaEntry
    });
    const unverifiedIngredients = [];

    for (const rm of rawMaterials) {
      const entry = pharmacopoeiaByMaterialId.get(String(rm._id));
      if (entry && entry.verified === false) {
        unverifiedIngredients.push({
          rawMaterialId: rm._id,
          name: rm.name,
          botanicalName: rm.botanicalName || entry.botanicalName || '',
          monographRef: rm.monographRef || entry.monographRef || '',
          source: entry.source || 'AI-generated'
        });
      }
    }

    if (unverifiedIngredients.length > 0 && req.body.acknowledgeUnverifiedRefs !== true) {
      return res.status(400).json({
        error: 'Batch contains raw materials with unverified pharmacopoeia monograph citations.',
        warning: `Unverified pharmacopoeia monograph citations found for ${unverifiedIngredients.length} ingredient(s). Set acknowledgeUnverifiedRefs: true in request body to proceed.`,
        unverifiedIngredients
      });
    }

    batch.bmrApprovedBy = req.user.id;
    batch.bmrApprovedByName = req.user.name;
    batch.bmrApprovedAt = new Date();

    if (unverifiedIngredients.length > 0) {
      batch.bmrUnverifiedAcknowledged = true;
      batch.bmrUnverifiedAcknowledgedBy = req.user.id;
      batch.bmrUnverifiedAcknowledgedByName = req.user.name;
      batch.bmrUnverifiedAcknowledgedAt = new Date();
    }

    await batch.save();
    if (req.io) {
      req.io.emit('mfg_batch_updated', batch);
    }
    res.json(batch);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the production batch request' });
  }
});

// PATCH /api/batch-productions/:id/stage/:stageIndex — Advance a manufacturing stage
router.patch('/:id/stage/:stageIndex', authorizeAny('manufacturing:edit', 'manufacturing:complete'), validate(schemas.batchStageUpdateSchema), idempotency, stages.advanceStage);

// PATCH /api/batch-productions/:id/stage/:stageIndex/verify — 4-eye stage verification
router.patch('/:id/stage/:stageIndex/verify', authorize('manufacturing:verify'), idempotency, stages.verifyStage);

// PATCH /api/batch-productions/:id/complete — Complete batch, record QC and inward finished stock
router.patch('/:id/complete', authorize('manufacturing:complete'), validate(schemas.batchCompleteSchema), idempotency, completion.completeBatch);

module.exports = router;
