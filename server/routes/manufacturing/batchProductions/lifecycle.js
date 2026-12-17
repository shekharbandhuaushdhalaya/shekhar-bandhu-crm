const express = require('express');
const BatchProduction = require('../../../models/BatchProduction');
const Challan = require('../../../models/Challan');
const LineClearance = require('../../../models/LineClearance');
const Warehouse = require('../../../models/Warehouse');
const { authorize } = require('../../../middleware/authorize');
const { authorizeAny } = require('../../../middleware/authorize');
const bpSchemas = require('../../../validation/batchProductionSchemas');
const { deductPackagingMaterials } = require('../../../services/batchProductionService');
const idempotency = require('../../../middleware/requiredIdempotency');
const mongoose = require('mongoose');
const { respondWithError } = require('../../../utils/httpErrors');
const { safeMessage } = require('../../../utils/httpErrors');
const schemas = require('../../../validation/schemas');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { validate } = require('../../../middleware/validate');

const router = express.Router();

// POST /api/batch-productions/:id/line-clearance — Submit checklist for independent verification.
router.post('/:id/line-clearance', authorize('manufacturing:edit'), idempotency, validate(bpSchemas.lineClearance), async (req, res) => {
  try {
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
router.patch('/:id/line-clearance/:clearanceId/verify', authorize('manufacturing:complete'), idempotency, async (req, res) => {
  try {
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

    const rawMaterials = await RawMaterial.find({ _id: { $in: Array.from(rmIds) } }).limit(rmIds.size).lean();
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
router.patch('/:id/stage/:stageIndex', authorizeAny('manufacturing:edit', 'manufacturing:complete'), validate(schemas.batchStageUpdateSchema), idempotency, async (req, res) => {
  try {
    const { status, notes, completedBy } = req.body;
    const stageIndex = parseInt(req.params.stageIndex, 10);

    const batch = await BatchProduction.findById(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });

    if (batch.status === 'cancelled') {
      return res.status(400).json({ error: 'Cannot update stages on a cancelled batch' });
    }
    if (batch.status === 'completed') {
      return res.status(400).json({ error: 'Cannot update stages on a completed batch' });
    }

    if (batch.status === 'completed' && batch.qcStatus === 'approved' && batch.releasedBy) {
      return res.status(400).json({ error: 'Released batch records are locked against direct mutation. Use /correct endpoint.' });
    }

    if (stageIndex < 0 || stageIndex >= batch.stages.length) {
      return res.status(400).json({ error: 'Invalid stage index' });
    }

    const stageNameForClearance = String(batch.stages[stageIndex].name || '').toLowerCase();
    if (status && status !== 'pending' && stageIndex > 0) {
      const previousStage = batch.stages[stageIndex - 1];
      const previousDispositionRecorded = ['completed', 'skipped'].includes(previousStage.status);
      const independentlyVerified = previousStage.verifiedBy && previousStage.verifiedAt &&
        previousStage.performedBy && String(previousStage.verifiedBy) !== String(previousStage.performedBy);
      if (!previousDispositionRecorded || !independentlyVerified) {
        return res.status(409).json({
          error: 'The preceding manufacturing stage must be completed or formally skipped and independently verified before this stage can start',
          code: 'PREVIOUS_STAGE_VERIFICATION_REQUIRED',
          previousStageIndex: stageIndex - 1
        });
      }
    }
    if (status === 'skipped' && !String(notes || '').trim()) {
      return res.status(400).json({ error: 'A documented reason is required when a manufacturing stage is skipped', code: 'STAGE_SKIP_REASON_REQUIRED' });
    }
    const requiredClearancePhase = stageNameForClearance.includes('filling') ? 'filling' :
      (stageNameForClearance.includes('packaging') || stageNameForClearance.includes('label')) ? 'packing' : null;
    if (requiredClearancePhase && batch.stages[stageIndex].status === 'pending' && status !== 'pending') {

      const phaseClearance = await LineClearance.findOne({ batchId: batch._id, phase: requiredClearancePhase });
      const c = phaseClearance && phaseClearance.checklist;
      const complete = Boolean(phaseClearance && phaseClearance.cleared === true && phaseClearance.submittedBy &&
        phaseClearance.verifiedBy && String(phaseClearance.submittedBy) !== String(phaseClearance.verifiedBy) &&
        phaseClearance.verifiedAt && phaseClearance.clearedBy && phaseClearance.clearedAt && c &&
        c.equipmentCleaned && c.previousMaterialsRemoved && c.previousLabelsDocumentsRemoved && c.areaVisuallyInspected);
      if (!complete) return res.status(409).json({
        error: 'A completed, independently verified ' + requiredClearancePhase + ' line-clearance checklist is required before this stage can start',
        code: 'STAGE_LINE_CLEARANCE_REQUIRED', phase: requiredClearancePhase
      });
    }

    // A newly created batch stays in draft until both pre-execution BMR approval
    // and a complete, independently recorded manufacturing line clearance exist.
    if (stageIndex === 0 && batch.stages[0].status === 'pending' && status !== 'pending') {

      const clearance = await LineClearance.findOne({ batchId: batch._id, phase: 'manufacturing' });
      const checklist = clearance && clearance.checklist;
      const clearanceComplete = Boolean(clearance && clearance.cleared === true &&
        clearance.submittedBy && clearance.verifiedBy && String(clearance.submittedBy) !== String(clearance.verifiedBy) &&
        clearance.verifiedAt && clearance.clearedBy && clearance.clearedAt && checklist &&
        checklist.equipmentCleaned && checklist.previousMaterialsRemoved &&
        checklist.previousLabelsDocumentsRemoved && checklist.areaVisuallyInspected);
      if (!clearanceComplete) {
        return res.status(400).json({ error: 'A completed, signed manufacturing line-clearance checklist is required before starting production' });
      }
      if (!batch.bmrApprovedBy || !batch.bmrApprovedByName || !batch.bmrApprovedAt) {
        return res.status(400).json({ error: 'Authenticated pre-execution BMR approval is required before starting production' });
      }
    }

    const validStatuses = ['pending', 'in_progress', 'completed', 'skipped', 'failed'];
    if (status && !validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid stage status' });
    }

    const currentStage = batch.stages[stageIndex];
    const newStatus = status || 'completed';
    if (req.body.equipmentId !== undefined) currentStage.equipmentId = req.body.equipmentId;

    if (['completed', 'skipped', 'failed'].includes(newStatus)) {
      if (!req.user || !req.user.id || !req.user.name) return res.status(401).json({ error: 'Authenticated operator identity is required to record a manufacturing stage disposition' });
      const TrainingRecord = require('../../../models/TrainingRecord');
      const now = new Date();
      const training = await TrainingRecord.findOne({
        userId: req.user.id,
        $or: [{ topic: currentStage.name }, { topic: /GMP|Good Manufacturing Practice/i }],
        trainedOn: { $lte: now }, validUntil: { $gt: now },
        trainedBy: { $nin: ['', null] }, certificateRef: { $nin: ['', null] },
        status: 'verified', verifiedBy: { $ne: req.user.id }, verifiedAt: { $ne: null }
      }).lean();
      if (!training) return res.status(400).json({ error: 'Current, independently verified, relevant GMP or stage-specific training evidence is required before this operator can complete the stage' });
      currentStage.operatorTrainingRecordId = training._id;
      currentStage.operatorTrainingTopic = training.topic;
      if (currentStage.equipmentId) {
        const Equipment = require('../../../models/Equipment');
        const equipmentId = currentStage?.equipmentId ? String(currentStage.equipmentId) : '';
        if (!/^[a-fA-F0-9]{24}$/.test(equipmentId)) return res.status(400).json({ error: 'A valid stage equipment identifier is required' });
        const equipment = await Equipment.findById(new mongoose.Types.ObjectId(equipmentId)).lean();
        if (!equipment || equipment.status !== 'active') return res.status(400).json({ error: 'Selected equipment is unavailable or not active' });
        const latestCalibration = (equipment.calibrationLogs || []).slice().sort((x, y) => new Date(y.calibratedOn || 0) - new Date(x.calibratedOn || 0))[0];
        if (!latestCalibration || latestCalibration.status !== 'verified' || !latestCalibration.verifiedBy ||
          !latestCalibration.verifiedAt || String(latestCalibration.calibratedByUser) === String(latestCalibration.verifiedBy) ||
          !latestCalibration.certificateNo || !latestCalibration.certificateRef || !latestCalibration.calibratedByUser ||
          !latestCalibration.nextDue || new Date(latestCalibration.nextDue) <= now ||
          !equipment.calibrationDueDate || new Date(equipment.calibrationDueDate) <= now) {
          return res.status(400).json({ error: 'Current, independently verified calibration certificate evidence is required before this stage can be completed' });
        }
        currentStage.equipmentName = equipment.name;
        currentStage.equipmentCalibrationStatus = 'valid';
        currentStage.equipmentCalibrationCertificateNo = latestCalibration.certificateNo;
      }
    }

    if (newStatus === 'in_progress') {
      currentStage.startedAt = currentStage.startedAt || new Date();
    }
    if (newStatus === 'completed' || newStatus === 'skipped' || newStatus === 'failed') {
      currentStage.completedAt = new Date();
      currentStage.completedBy = req.user.name;
      currentStage.performedBy = req.user.id;
      currentStage.performedByName = req.user.name;
    }
    if (notes !== undefined) {
      currentStage.notes = notes;
    }
    currentStage.status = newStatus;
    if (stageIndex === 0 && newStatus !== 'pending') batch.status = 'in_progress';

    if (req.body.actualYieldQty !== undefined) {
      const actualYieldVal = Number(req.body.actualYieldQty);
      batch.actualYieldQty = actualYieldVal;

      if (batch.plannedYields && batch.plannedYields.length > 0) {
        if (batch.plannedYields.length === 1) {
          batch.yields = [{
            productId: batch.plannedYields[0].productId,
            actualYieldQty: actualYieldVal,
            packing: 1,
            size: batch.plannedYields[0].size || ''
          }];
        } else {
          batch.yields = batch.plannedYields.map((py, idx) => ({
            productId: py.productId,
            actualYieldQty: idx === 0 ? actualYieldVal : 0,
            packing: 1,
            size: py.size || ''
          }));
        }
      } else {
        batch.yields = [{
          productId: batch.productId,
          actualYieldQty: actualYieldVal,
          packing: 1,
          size: batch.size || ''
        }];
      }
    }

    if (newStatus === 'failed') {
      // If any stage fails, the entire batch run fails immediately
      batch.status = 'rejected';
      batch.qcStatus = 'rejected';
      batch.actualYieldQty = 0;
      batch.wasteQty = batch.plannedQty;
      batch.variancePercent = -100;
      batch.endDate = new Date();
      batch.qcNotes = `Batch failed at stage [${currentStage.name}]${notes ? ` — Reason: ${notes}` : ''}. QC Inspector / Operator: ${completedBy || 'Operator'}`;
    }

    // Stock is issued only through the independently verified dispensing workflow.
    if (Array.isArray(req.body.stageIngredients) && req.body.stageIngredients.length > 0) {
      return res.status(409).json({ error: 'Direct stage material deduction is disabled. Create and independently verify a material dispensing record first.' });
    }
    if (newStatus === 'completed' && batch.bomSnapshot && Array.isArray(batch.bomSnapshot.ingredients)) {
      const basis = Number(batch.bomSnapshot.formulationBasis || 100);
      const multiplier = basis > 0 ? Number(batch.plannedQty || 0) / basis : 0;
      const requiredLines = batch.bomSnapshot.ingredients.filter(ingredient =>
        ingredient.itemType !== 'packaging' &&
        (ingredient.stageName ? ingredient.stageName === currentStage.name : stageIndex === 0));
      for (const ingredient of requiredLines) {
        const requiredQty = ingredient.qtyRequiredForBatch !== undefined && ingredient.qtyRequiredForBatch !== null
          ? Number(ingredient.qtyRequiredForBatch)
          : Number(ingredient.qtyRequired || 0) * multiplier;
        const consumedQty = (batch.ingredientsConsumed || [])
          .filter(item => String(item.rawMaterialId) === String(ingredient.rawMaterialId) &&
            Number.isInteger(item.stageIndex) && Number(item.stageIndex) === stageIndex)
          .reduce((sum, item) => sum + Number(item.qtyConsumed || 0), 0);
        if (consumedQty + 0.0001 < requiredQty) {
          return res.status(409).json({
            error: 'Required materials must be dispensed and independently verified before this manufacturing stage can be completed',
            code: 'MATERIAL_DISPENSING_REQUIRED',
            rawMaterialId: ingredient.rawMaterialId,
            requiredQty: Number(requiredQty.toFixed(2)),
            verifiedDispensedQty: Number(consumedQty.toFixed(2))
          });
        }
      }
    }

    // Process loss belongs to the stage that produced it: the operator records what
    // entered and what left, and a reason is mandatory whenever material is lost.
    // wasteQty is recomputed from the previous stage value so a re-saved stage does
    // not double count.
    const readQty = value => (value === undefined || value === null || value === '' ? null : Number(value));
    const stageInputQty = readQty(req.body.inputQty);
    const stageOutputQty = readQty(req.body.outputQty);
    if (typeof req.body.lossReason === 'string') currentStage.lossReason = req.body.lossReason.trim();
    if (stageInputQty !== null) currentStage.inputQty = stageInputQty;
    if (stageOutputQty !== null) currentStage.outputQty = stageOutputQty;

    if (newStatus === 'completed' && stageInputQty !== null && stageOutputQty !== null) {
      const previousLoss = Number(currentStage.lossQty || 0);
      const loss = Math.max(0, stageInputQty - stageOutputQty);
      currentStage.lossQty = Number(loss.toFixed(3));
      currentStage.lossPercent = stageInputQty > 0 ? Number(((loss / stageInputQty) * 100).toFixed(2)) : 0;

      if (loss > 0 && !String(currentStage.lossReason || '').trim()) {
        return res.status(400).json({
          error: 'A loss reason is required when a stage records process loss',
          code: 'STAGE_LOSS_REASON_REQUIRED',
          lossQty: currentStage.lossQty,
          lossPercent: currentStage.lossPercent,
        });
      }

      batch.wasteQty = Math.max(0, Number(batch.wasteQty || 0) - previousLoss + currentStage.lossQty);
      if (currentStage.lossQty > 0 && !String(batch.wasteReason || '').trim()) {
        batch.wasteReason = currentStage.lossReason;
      }
    }

    // If yields submitted at stage completion (e.g. packaging stage freely adjusted split), save them
    if (req.body.yields && Array.isArray(req.body.yields) && req.body.yields.length > 0) {
      batch.yields = req.body.yields.map(y => ({
        productId: y.productId,
        actualYieldQty: Number(y.actualYieldQty) || 0,
        packing: Number(y.packing) || 1,
        size: y.size || ''
      }));
      const totalYield = batch.yields.reduce((s, y) => s + y.actualYieldQty, 0);
      batch.actualYieldQty = totalYield;
    }

    const allDone = batch.stages.every(s => s.status === 'completed' || s.status === 'skipped');
    if (allDone && batch.status === 'in_progress') {
      batch.status = 'qc_hold';
    }

    await batch.save();
    if (req.io) {
      req.io.emit('mfg_stage_updated', batch);
      if (batch.status === 'qc_hold') {
        req.io.emit('qc_hold_alert', { batchNo: batch.batchNo, productId: batch.productId });
      }
    }
    res.json(batch);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// PATCH /api/batch-productions/:id/stage/:stageIndex/verify — 4-eye stage verification
router.patch('/:id/stage/:stageIndex/verify', authorize('manufacturing:verify'), idempotency, async (req, res) => {
  try {
    const stageIndex = parseInt(req.params.stageIndex, 10);
    const batch = await BatchProduction.findById(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });

    if (batch.status === 'completed' && batch.qcStatus === 'approved' && batch.releasedBy) {
      return res.status(400).json({ error: 'Released batch records are locked against direct mutation' });
    }

    if (stageIndex < 0 || stageIndex >= batch.stages.length) {
      return res.status(400).json({ error: 'Invalid stage index' });
    }

    const stage = batch.stages[stageIndex];
    if (!['completed', 'skipped'].includes(stage.status)) {
      return res.status(400).json({ error: 'Stage must be completed or formally skipped before verification' });
    }

    if (!req.user || !req.user.id || !req.user.name) return res.status(401).json({ error: 'Authenticated verifier identity is required' });
    const userId = req.user.id.toString();
    const performedById = stage.performedBy ? stage.performedBy.toString() : null;

    if (userId && performedById && userId === performedById) {
      return res.status(400).json({ error: 'Performer cannot verify their own stage — 4-eye verification required' });
    }

    stage.verifiedBy = req.user.id;
    stage.verifiedByName = req.user.name;
    stage.verifiedAt = new Date();

    await batch.save();
    if (req.io) {
      req.io.emit('mfg_stage_updated', batch);
    }
    res.json(batch);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// PATCH /api/batch-productions/:id/complete — Complete batch, record QC and inward finished stock
router.patch('/:id/complete', authorize('manufacturing:complete'), validate(schemas.batchCompleteSchema), idempotency, async (req, res) => {
  try {
    const {
      actualYieldQty,
      wasteQty,
      wasteReason,
      qcNotes,
      packing,
      yields,
      qcStatus,
      warehouseId,
      jobWorkerCertificateRef,
      coaDocumentRef,
      jobWorkCharges
    } = req.body;

    if (actualYieldQty === undefined) {
      return res.status(400).json({ error: 'Actual yield quantity is required' });
    }

    const valYield = Number(actualYieldQty);
    if (!Number.isFinite(valYield) || valYield <= 0) {
      return res.status(400).json({ error: 'Actual yield must be a finite positive number' });
    }

    let batch = await BatchProduction.findById(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });

    // A client may retry after the completion transaction committed but the
    // response was lost. Return the authoritative existing transfer instead of
    // treating a successful completion as a failed retry.
    if (batch.status === 'completed') {
      if (!batch.productionTransferChallanId) {
        return res.status(409).json({
          error: 'Batch is completed but has no linked production-transfer Challan',
          code: 'COMPLETED_BATCH_TRANSFER_MISSING'
        });
      }

      const existingChallan = await Challan.findById(batch.productionTransferChallanId).lean();
      if (!existingChallan) {
        return res.status(409).json({
          error: 'The completed batch transfer Challan could not be found; reconcile the batch before retrying',
          code: 'COMPLETED_BATCH_TRANSFER_MISSING'
        });
      }
      return res.json({
        batch,
        challan: {
          _id: existingChallan._id,
          challanNo: existingChallan.challanNo,
          status: existingChallan.status,
          challanType: existingChallan.challanType,
          sourceWarehouseId: existingChallan.warehouseId,
          sourceWarehouseName: existingChallan.warehouseName,
          destinationWarehouseId: existingChallan.destinationWarehouseId,
          destinationWarehouseName: existingChallan.destinationWarehouseName
        }
      });
    }
    if (batch.status === 'rejected') {
      return res.status(400).json({ error: 'Rejected batch cannot be completed' });
    }
    if (batch.status === 'cancelled') {
      return res.status(400).json({ error: 'Cannot complete a cancelled batch' });
    }

    // Build the yields list: body yields > stage-saved yields > default fallback
    const yieldsList = yields && Array.isArray(yields) && yields.length > 0 ? yields :
      (batch.yields && batch.yields.length > 0 ? batch.yields.map(y => ({
        productId: y.productId.toString(),
        actualYieldQty: y.actualYieldQty,
        packing: y.packing || 1,
        size: y.size || ''
      })) : [{
        productId: batch.productId.toString(),
        actualYieldQty: valYield,
        packing: packing || 1
      }]);

    const splitYieldTotal = yieldsList.reduce((sum, item) => sum + Number(item.actualYieldQty || 0), 0);
    if (!Number.isFinite(splitYieldTotal) || Math.abs(splitYieldTotal - valYield) > 0.0001) {
      return res.status(400).json({
        error: 'The sum of size-wise actual yields must equal the batch actual yield',
        code: 'YIELD_SPLIT_MISMATCH',
        actualYieldQty: valYield,
        splitYieldTotal
      });
    }
    // Yield variance is a performance measure, not proof that material was
    // physically discarded. Use only explicitly recorded wastage (from this
    // request or an earlier batch-stage record) for the waste register.
    const enteredWaste = wasteQty !== undefined ? Number(wasteQty) : Number(batch.wasteQty || 0);
    const enteredWasteReason = wasteReason !== undefined
      ? String(wasteReason || '').trim()
      : String(batch.wasteReason || '').trim();
    if (!Number.isFinite(enteredWaste) || enteredWaste < 0) {
      return res.status(400).json({ error: 'Waste quantity must be a finite, non-negative number', code: 'INVALID_WASTE_QUANTITY' });
    }
    if (enteredWaste > 0 && !enteredWasteReason) {
      return res.status(400).json({ error: 'A documented reason is required when waste quantity is recorded', code: 'WASTE_REASON_REQUIRED' });
    }

    // Validate products exist
    const Product = require('../../../models/Product');
    const productIds = yieldsList.map(y => y.productId);
    const products = await Product.find({ _id: { $in: productIds } }).limit(productIds.length);
    const productMap = {};
    products.forEach(p => { productMap[p._id.toString()] = p; });

    for (const y of yieldsList) {
      if (!productMap[y.productId]) {
        return res.status(404).json({ error: `Yield product not found: ${y.productId}` });
      }
      const yQty = Number(y.actualYieldQty);
      if (isNaN(yQty) || yQty < 0) {
        return res.status(400).json({ error: 'Yield quantity must be a non-negative number' });
      }
    }

    // Finished-product QC is a separate post-completion workflow.
    const manufacturingStages = (batch.stages || []).filter(stage => String(stage.name || '').trim().toLowerCase() !== 'qc testing');
    const allDone = manufacturingStages.every(s => s.status === 'completed' || s.status === 'skipped');
    if (!allDone) {
      const pending = manufacturingStages.filter(s => s.status === 'pending' || s.status === 'in_progress').map(s => s.name);
      return res.status(400).json({ error: `Cannot complete batch. Pending stages: ${pending.join(', ')}` });
    }

    // A batch may enter completion only when every critical stage has a complete,
    // independently reviewed execution record. This mirrors the evidence required
    // for eventual market release, so completion cannot create an unreleasable batch.
    const criticalStages = manufacturingStages;
    const stageEvidenceIssues = [];
    for (const stage of criticalStages) {
      const label = String(stage.name || 'Unnamed stage');
      if (!['completed', 'skipped'].includes(stage.status)) {
        stageEvidenceIssues.push('Stage is not completed or formally skipped: ' + label);
        continue;
      }
      const independentlyVerified = Boolean(stage.performedBy && stage.verifiedBy && stage.verifiedAt &&
        String(stage.performedBy) !== String(stage.verifiedBy));
      if (!independentlyVerified) {
        stageEvidenceIssues.push('Independent operator and verifier evidence is missing: ' + label);
      }
      if (stage.status === 'skipped') {
        if (!String(stage.notes || '').trim()) stageEvidenceIssues.push('Documented skip reason is missing: ' + label);
        continue;
      }
      if (!stage.performedByName) stageEvidenceIssues.push('Operator identity is missing: ' + label);
      if (!stage.isDualSigned) stageEvidenceIssues.push('Independent Chemist and QA signatures are missing: ' + label);
      if (!stage.operatorTrainingRecordId) stageEvidenceIssues.push('Verified operator training evidence is missing: ' + label);
      if (!stage.equipmentId || stage.equipmentCalibrationStatus !== 'valid') {
        stageEvidenceIssues.push('Verified equipment calibration evidence is missing: ' + label);
      }
    }
    if (stageEvidenceIssues.length) {
      return res.status(400).json({
        error: 'Critical manufacturing stage evidence must be complete before batch completion',
        code: 'STAGE_EXECUTION_EVIDENCE_INCOMPLETE',
        missingEvidence: stageEvidenceIssues
      });
    }

    // QC approval is a separate, specification-driven workflow. Completion may
    // record a pending disposition or a rejection, but cannot self-approve QC
    // using legacy summary fields supplied in this request.
    const qcDisposition = qcStatus || 'pending';
    if (!['pending', 'approved', 'rejected'].includes(qcDisposition)) {
      return res.status(400).json({ error: 'QC disposition must be pending, approved, or rejected' });
    }
    if (qcDisposition !== 'pending') {
      return res.status(409).json({
        error: 'Batch completion cannot approve or reject QC using legacy disposition fields; record actual specification-linked test results through the QC workflow',
        code: 'SPECIFICATION_QC_DISPOSITION_REQUIRED',
        nextStep: 'Record actual results through qc-tests; failed results place the batch on QC hold, while passing mandatory results require independent QA review'
      });
    }

    // Never compensate for missing stage dispensing by silently deducting
    // unverified raw-material stock during finished-goods receipt. Every
    // formula line must already be linked to stage-level dispensing evidence.
    const formulaIngredients = Array.isArray(batch.bomSnapshot?.ingredients) ? batch.bomSnapshot.ingredients : [];
    const consumedLines = Array.isArray(batch.ingredientsConsumed) ? batch.ingredientsConsumed : [];
    const missingDispensing = formulaIngredients.filter(ingredient => {
      // Vendor-packed packaging is not issued from this facility's stores.
      if (ingredient.itemType === 'packaging' && batch.packagingMode !== 'self_packed') return false;
      const rawMaterialId = ingredient.rawMaterialId && ingredient.rawMaterialId._id
        ? String(ingredient.rawMaterialId._id) : String(ingredient.rawMaterialId || '');
      if (!rawMaterialId) return true;
      const stageName = String(ingredient.stageName || '').trim().toLowerCase();
      const expectedStageIndex = stageName
        ? (batch.stages || []).findIndex(stage => String(stage.name || '').trim().toLowerCase() === stageName)
        : 0;
      if (expectedStageIndex < 0) return true;
      return !consumedLines.some(consumed => {
        const consumedMaterialId = consumed.rawMaterialId && consumed.rawMaterialId._id
          ? String(consumed.rawMaterialId._id) : String(consumed.rawMaterialId || '');
        return consumedMaterialId === rawMaterialId &&
          Number(consumed.stageIndex) === expectedStageIndex &&
          Boolean(String(consumed.dispensingNo || '').trim());
      });
    });
    if (missingDispensing.length > 0) {
      return res.status(409).json({
        error: 'Every formula material must be issued through the independently verified dispensing workflow before batch completion',
        code: 'MATERIAL_DISPENSING_REQUIRED',
        missingMaterials: missingDispensing.map(item => ({
          rawMaterialId: item.rawMaterialId && item.rawMaterialId._id ? item.rawMaterialId._id : item.rawMaterialId,
          stageName: item.stageName || ''
        }))
      });
    }

    if (typeof warehouseId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(warehouseId)) {
      return res.status(400).json({ error: 'A valid finished-goods warehouse is required' });
    }
    const warehouse = await Warehouse.findById(warehouseId);
    if (!warehouse) {
      return res.status(404).json({ error: 'Finished-goods storage warehouse was not found.' });
    }

    // Do not consume packaging stock until all preconditions above have passed.
    // A rejected completion attempt must leave packaging inventory untouched.
    if (!batch.packagingDeducted) {
      if (batch.packagingMode === 'self_packed') {
        await deductPackagingMaterials(batch, yieldsList);
      } else {
        batch.packagingDeducted = true;
      }
    }

    // Persist only the pending or rejected disposition validated above.
    batch.qcStatus = qcDisposition;
    batch.qcPassedByUser = qcDisposition === 'pending' ? null : req.user.id;
    batch.qcPassedBy = qcDisposition === 'pending' ? '' : req.user.name;
    batch.jobWorkerCertificateRef = jobWorkerCertificateRef || '';
    batch.coaDocumentRef = coaDocumentRef || '';
    batch.jobWorkCharges = Number(jobWorkCharges) || 0;
    // Completion is not a QC test event. Actual results are recorded only through
    // the specification-linked QC workflow with analyst identity and timestamp.
    batch.qcParameters = {};

    const totalCost = batch.rawMaterialCost + (batch.overheadCost || 0) + batch.jobWorkCharges;

    // Persist actual yields on batch document
    batch.yields = yieldsList.map(y => ({
      productId: y.productId,
      actualYieldQty: Number(y.actualYieldQty),
      packing: y.packing || 1,
      size: productMap[y.productId] ? (productMap[y.productId].size || '') : ''
    }));

    // Compute cost allocation weight for each yield item
    let totalAllocWeight = 0;
    const yieldItemsWithWeight = yieldsList.map(y => {
      const p = productMap[y.productId];
      const val = p.mrp || p.price || 1;
      const allocWeight = Number(y.actualYieldQty) * val;
      totalAllocWeight += allocWeight;
      return {
        ...y,
        allocWeight,
        product: p
      };
    });

    const createdEntries = [];

    for (const item of yieldItemsWithWeight) {
      const pct = totalAllocWeight > 0 ? (item.allocWeight / totalAllocWeight) : (1 / yieldItemsWithWeight.length);
      const allocatedCost = totalCost * pct;
      const unitCost = item.actualYieldQty > 0 ? (allocatedCost / Number(item.actualYieldQty)) : 0;

      createdEntries.push({
        name: item.product.name,
        size: item.product.size || 'Std',
        qty: Number(item.actualYieldQty),
        boxes: Number(item.actualYieldQty),
        unitCost: Number(unitCost.toFixed(2))
      });
    }

    // Production is completed at the manufacturing house first. The finished goods are
    // therefore received into the manufacturing warehouse, and a SALE CHALLAN-style
    // transfer document is created for the user-selected destination. The Challan is the
    // authoritative document for the subsequent physical transfer.
    const now = new Date();
    const ManufacturingUnit = require('../../../models/ManufacturingUnit');
    const { completeProductionReceiptAndCreateTransfer } = require('../../../services/challanInventoryService');
    let productionWarehouse = await Warehouse.findOne({ manufacturingUnitId: batch.manufacturingUnitId, type: 'manufacturing' });
    if (!productionWarehouse) {
      productionWarehouse = await Warehouse.findOne({ type: 'manufacturing', name: batch.manufacturingUnitName });
      if (productionWarehouse && !productionWarehouse.manufacturingUnitId) {
        productionWarehouse.manufacturingUnitId = batch.manufacturingUnitId;
        await productionWarehouse.save();
      }
    }
    if (!productionWarehouse) {
      const unit = await ManufacturingUnit.findById(batch.manufacturingUnitId).lean();
      if (!unit) return res.status(404).json({ error: 'Manufacturing unit not found for production stock location.' });
      productionWarehouse = await Warehouse.create({
        name: `${unit.name} — Production House`,
        type: 'manufacturing',
        manufacturingUnitId: unit._id,
        addressLine1: unit.addressLine1 || '',
        city: unit.city || '',
        state: unit.state || '',
        pincode: unit.pincode || '',
        contactPerson: unit.contactPerson || '',
        phone: unit.phone || ''
      });
    }
    if (String(productionWarehouse._id) === String(warehouse._id)) {
      return res.status(400).json({ error: 'Finished-goods destination must be different from the production house.' });
    }
    if (batch.shelfLifeMonths) {
      const exp = new Date(now);
      exp.setMonth(exp.getMonth() + batch.shelfLifeMonths);
      batch.expiryDate = exp;
    }

    const challanItems = yieldItemsWithWeight.map(item => {
      const pct = totalAllocWeight > 0 ? (item.allocWeight / totalAllocWeight) : (1 / yieldItemsWithWeight.length);
      const allocatedCost = totalCost * pct;
      const unitCost = item.actualYieldQty > 0 ? (allocatedCost / Number(item.actualYieldQty)) : 0;
      return {
        productId: item.productId,
        name: item.product.name,
        qty: Number(item.actualYieldQty),
        rate: Number(unitCost.toFixed(2)),
        packing: Number(item.packing) || 1,
        hsnCode: item.product.hsnCode || '',
        gstRate: item.product.gstRate || 0,
        batchNo: batch.batchNo,
        vendorName: 'In-House Production',
        manufacturingUnitId: batch.manufacturingUnitId,
        manufacturingUnitName: batch.manufacturingUnitName
      };
    });

    // The actual finished-goods receipt + transfer Challan creation is performed
    // atomically after all batch validation/cost/backfill work is complete.
    let challan = null;

    const valWaste = enteredWaste;
    const variancePct = batch.plannedQty > 0 ? Number((((valYield - batch.plannedQty) / batch.plannedQty) * 100).toFixed(2)) : 0;

    batch.actualYieldQty = valYield;
    batch.wasteQty = valWaste;
    batch.wasteReason = valWaste > 0 ? enteredWasteReason : '';
    batch.variancePercent = variancePct;
    batch.unitProductionCost = valYield > 0 ? Number((totalCost / valYield).toFixed(2)) : 0;

    const splitSummary = createdEntries.map(e => `${e.name} (${e.size}): ${e.qty} units (${e.boxes} boxes @ ₹${e.unitCost}/unit)`).join('\n');
    batch.qcNotes = `${qcNotes ? qcNotes.trim() + '\n\n' : ''}Packaging Split Inward:\n${splitSummary}`;
    batch.status = 'completed';
    batch.endDate = now;
    batch.mfgDate = now;

    // Preserve manufacturing stage evidence exactly as recorded. QC tests and
    // review occur after completion; skipped stages retain their formal disposition.

    const { generateAtomicDocumentNumber } = require('../../../utils/documentCounter');
    const challanNo = await generateAtomicDocumentNumber('productionTransferChallanNo', 'CH', 5);
    const completed = await completeProductionReceiptAndCreateTransfer({
      batch,
      challanItems,
      productionWarehouse,
      destinationWarehouse: warehouse,
      challanNo,
      now,
      expectedUpdatedAt: batch.updatedAt || null,
      userId: req.user ? req.user.id : null,
      createdBy: req.user && req.user.name ? req.user.name : 'System'
    });
    batch = completed.batch;
    challan = completed.challan;
    if (req.io) {
      req.io.emit('mfg_batch_completed', batch);
      req.io.emit('challan_created', challan);
    }
    res.json({ batch, challan: { _id: challan._id, challanNo: challan.challanNo, status: challan.status, challanType: challan.challanType, sourceWarehouseId: challan.warehouseId, sourceWarehouseName: challan.warehouseName, destinationWarehouseId: challan.destinationWarehouseId, destinationWarehouseName: challan.destinationWarehouseName } });
  } catch (err) {
    const statusCode = err.statusCode || (err.code === 'BATCH_CHANGED_DURING_COMPLETION' ? 409 : 500);
    res.status(statusCode).json({
      error: safeMessage(err, 'Unable to complete the batch operation'),
      ...(err.code ? { code: err.code } : {})
    });
  }
});

module.exports = router;
