const express = require('express');
const BatchProduction = require('../../../models/BatchProduction');
const RawMaterialEntry = require('../../../models/RawMaterialEntry');
const RawMaterialLedger = require('../../../models/RawMaterialLedger');
const { authorize } = require('../../../middleware/authorize');
const bpSchemas = require('../../../validation/batchProductionSchemas');
const idempotency = require('../../../middleware/requiredIdempotency');
const { loadRawMaterialEntryDocumentsById } = require('../../../services/batchCancellationReadService');
const { logAction } = require('../../../utils/auditLogger');
const { safeMessage } = require('../../../utils/httpErrors');
const schemas = require('../../../validation/schemas');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { validate } = require('../../../middleware/validate');
const { withTransaction } = require('../../../utils/withTransaction');
const MaterialDispensing = require('../../../models/MaterialDispensing');
const productionPosting = require('../../../services/productionPostingService');

const router = express.Router();

// PATCH /api/batch-productions/:id/correct — Controlled audit correction for released batches
router.patch('/:id/correct', authorize('manufacturing:correctReleased'), idempotency, validate(bpSchemas.correction), async (req, res) => {
  try {
    const { reason, updates } = req.body;
    if (!reason || typeof reason !== 'string' || reason.trim().length === 0) {
      return res.status(400).json({ error: 'A mandatory justification reason is required to correct a released batch' });
    }

    const batch = await BatchProduction.findById(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });

    const AuditLog = require('../../../models/AuditLog');
    // The audit record is written first and must succeed: a correction without evidence must not be applied.
    await AuditLog.create({
      action: 'CORRECT_RELEASED_BATCH',
      description: `Controlled correction of released batch ${batch.batchNo}: ${reason.trim()}`,
      resource: 'BatchProduction',
      resourceId: String(batch._id),
      userId: req.user?.id || null,
      userName: req.user?.name || '',
      userEmail: req.user?.email || '',
      reason: reason.trim(),
      details: {
        batchNo: batch.batchNo,
        previousState: {
          qcNotes: batch.qcNotes,
          notes: batch.notes
        },
        requestedUpdates: updates
      }
    });

    if (updates && typeof updates === 'object') {
      if (updates.qcNotes !== undefined) batch.qcNotes = updates.qcNotes;
      if (updates.notes !== undefined) batch.notes = updates.notes;
    }

    await batch.save();
    res.json({ message: 'Controlled audit correction applied successfully', batch });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// PATCH /api/batch-productions/:id/cancel — Cancel active production run, revert raw materials stock
router.patch('/:id/cancel', authorize('manufacturing:edit'), validate(schemas.batchCancelSchema), idempotency, async (req, res) => {
  try {
    const batch = await withTransaction(async session => {
      const current = await BatchProduction.findById(req.params.id).session(session);
      if (!current) throw Object.assign(new Error('Batch production run not found'), { status: 404, code: 'BATCH_NOT_FOUND' });
      if (current.status === 'completed') throw Object.assign(new Error('Cannot cancel a completed batch'), { status: 400, code: 'BATCH_COMPLETED' });
      if (current.status === 'cancelled') throw Object.assign(new Error('Batch is already cancelled'), { status: 409, code: 'BATCH_ALREADY_CANCELLED' });

      const consumedEntriesById = await loadRawMaterialEntryDocumentsById(
        current.ingredientsConsumed || [],
        RawMaterialEntry,
        session
      );
      for (let idx = 0; idx < (current.ingredientsConsumed || []).length; idx += 1) {
        const item = current.ingredientsConsumed[idx];
        const entry = consumedEntriesById.get(String(item.rawMaterialEntryId?._id || item.rawMaterialEntryId || ''));
        if (!entry) throw Object.assign(new Error(`Consumed raw-material entry ${item.rawMaterialEntryId} no longer exists; reconcile before cancelling`), { status: 409, code: 'RAW_MATERIAL_ENTRY_NOT_FOUND' });
        const restoredQty = Number(item.qtyConsumed || 0);
        const issuedQty = Number(entry.issuedQty || 0);
        if (!Number.isFinite(restoredQty) || restoredQty < 0 ||
          !Number.isFinite(issuedQty) || issuedQty + 0.0001 < restoredQty) {
          throw Object.assign(new Error('Issued raw-material balance does not reconcile with consumed batch quantities; investigate before cancellation'), { status: 409, code: 'BATCH_ISSUED_BALANCE_CONFLICT' });
        }
        entry.qty = Number((Number(entry.qty || 0) + restoredQty).toFixed(2));
        entry.issuedQty = Number((issuedQty - restoredQty).toFixed(2));
        await entry.save({ session });
        await RawMaterialLedger.create([{
          rawMaterialId: item.rawMaterialId,
          warehouseId: entry.warehouseId,
          warehouseName: entry.warehouseName || '',
          type: 'IN',
          qty: Number(item.qtyConsumed || 0),
          balance: entry.qty,
          reference: `BATCH-CANCEL:${current.batchNo}`,
          movementKey: `batch-cancel:${current._id}:${idx}`,
          note: `Raw material restored after cancelling batch ${current.batchNo}`,
          createdBy: req.user?.name || 'System',
          batchNo: entry.batchNo || '',
        }], { session });
      }

      // Release the unconsumed balance still owned by this batch. Consumed
      // quantities were restored above; their reservedQty was already reduced
      // when dispensing was independently verified.
      for (const reservation of current.ingredientsReserved || []) {
        const qtyToRelease = Number(reservation.qtyReserved || 0);
        if (!Number.isFinite(qtyToRelease) || qtyToRelease < 0) {
          throw Object.assign(new Error('Batch contains an invalid outstanding material reservation'), { status: 409, code: 'INVALID_BATCH_RESERVATION' });
        }
        if (qtyToRelease <= 0) continue;
        const released = await RawMaterialEntry.updateOne({
          _id: reservation.rawMaterialEntryId,
          rawMaterialId: reservation.rawMaterialId,
          reservedQty: { $gte: qtyToRelease }
        }, { $inc: { reservedQty: -qtyToRelease } }, { session });
        if (released.modifiedCount !== 1) {
          throw Object.assign(new Error('Could not safely release an outstanding batch reservation; reconcile the stock ledger before retrying'), { status: 409, code: 'BATCH_RESERVATION_RELEASE_CONFLICT' });
        }
      }
      current.ingredientsReserved = [];

      current.stages.forEach(s => {
        if (s.status === 'in_progress') { s.status = 'pending'; s.startedAt = null; }
      });
      current.status = 'cancelled';
      current.endDate = new Date();
      await current.save({ session });
      // The material is back on the shelf, so the work-in-progress journal that took it
      // out must be reversed. A locked period throws here, which is correct.
      const dispensings = await MaterialDispensing.find({ batchId: current._id })
        .select('_id').limit(500).session(session).lean();
      await productionPosting.reverseMaterialIssues({
        batch: current,
        dispensingIds: dispensings.map(record => record._id),
        reason: `Batch ${current.batchNo} cancelled`,
        postedBy: req.user?.id || null,
        session
      });
      return current;
    });

    if (req.io) {
      req.io.emit('mfg_batch_cancelled', { batchNo: batch.batchNo, id: batch._id });
      req.io.emit('inventory_updated', { type: 'batch_cancelled', batchNo: batch.batchNo });
    }
    await logAction({ action: 'BATCH_CANCELLED', description: `Cancelled batch ${batch.batchNo} and restored consumed raw materials`, details: { id: batch._id, batchNo: batch.batchNo }, req });
    res.json(batch);
  } catch (err) {
    res.status(err.status || 500).json({ error: safeMessage(err, 'Unable to complete the batch operation'), code: err.code || 'BATCH_CANCEL_FAILED' });
  }
});

module.exports = router;
