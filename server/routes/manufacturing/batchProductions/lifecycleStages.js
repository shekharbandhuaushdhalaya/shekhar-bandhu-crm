// Stage progression for a running batch: advancing a stage and the four-eye verification of
// it. The routes are registered in lifecycle.js.
const BatchProduction = require('../../../models/BatchProduction');
const LineClearance = require('../../../models/LineClearance');
const mongoose = require('mongoose');
const { sendInternalError } = require('../../../utils/sendInternalError');

async function advanceStage(req, res) {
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
}

async function verifyStage(req, res) {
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
}

module.exports = { advanceStage, verifyStage };
