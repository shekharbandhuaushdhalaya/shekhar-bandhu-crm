const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const RetentionSample = require('../../models/RetentionSample');
const BatchProduction = require('../../models/BatchProduction');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');
const { LIST_CAP } = require('../../utils/queryLimits');

const numeric = z.union([z.number(), z.string()]);
const retentionSchemas = {
  create: z.object({
    batchId: z.string().optional(),
    qtyRetained: numeric.optional(),
    unit: z.string().optional(),
    storageLocation: z.string().optional(),
    retentionUntil: z.union([z.string(), z.number()]).optional(),
  }).passthrough(),
  dispose: z.object({
    disposalMethod: z.string().optional(),
    witnessedBy: z.string().optional(),
    disposalNotes: z.string().optional(),
  }).passthrough().default({}),
};

const router = express.Router();

// GET /api/retention-samples — List reference/retention samples
router.get('/', authorize('manufacturing:view'), async (req, res) => {
  try {
    const { status, batchId, dueForDisposal } = req.query;
    if (status !== undefined && (typeof status !== 'string' || !['all', 'stored', 'disposed', 'used_for_investigation'].includes(status))) return res.status(400).json({ error: 'Invalid retention sample status' });
    if (batchId !== undefined && (typeof batchId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(batchId))) return res.status(400).json({ error: 'Invalid batch identifier' });
    if (dueForDisposal !== undefined && !['true', 'false'].includes(dueForDisposal)) return res.status(400).json({ error: 'Invalid disposal filter' });
    const filter = {};
    if (status && status !== 'all') filter.status = { $eq: status };
    if (batchId) filter.batchId = { $eq: new mongoose.Types.ObjectId(batchId) };

    if (dueForDisposal === 'true') {
      filter.retentionUntil = { $lte: new Date() };
      filter.status = { $eq: 'stored' };
    }

    const list = await RetentionSample.find(filter).limit(LIST_CAP).sort({ retentionUntil: 1 }).lean();
    res.json(list);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/retention-samples — Log new retention sample
router.post('/', authorize('manufacturing:edit'), idempotency, validate(retentionSchemas.create), async (req, res) => {
  try {
    const { batchId, qtyRetained, unit = 'units', storageLocation, retentionUntil } = req.body;
    const retainedQty = Number(qtyRetained);
    if (typeof batchId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(batchId) || !Number.isFinite(retainedQty) || retainedQty <= 0) {
      return res.status(400).json({ error: 'A valid batch identifier and positive qtyRetained are required' });
    }

    const batch = await BatchProduction.findById(new mongoose.Types.ObjectId(batchId)).populate('productId');
    if (!batch) return res.status(404).json({ error: 'Batch not found' });

    let finalRetentionUntil = retentionUntil ? new Date(retentionUntil) : null;
    if (!finalRetentionUntil) {
      const baseDate = batch.expiryDate ? new Date(batch.expiryDate) : (batch.mfgDate ? new Date(batch.mfgDate.getTime() + (batch.shelfLifeMonths || 36) * 30 * 24 * 60 * 60 * 1000) : new Date(Date.now() + 3 * 365 * 24 * 60 * 60 * 1000));
      finalRetentionUntil = new Date(baseDate.getTime() + 365 * 24 * 60 * 60 * 1000); // expiryDate + 1 year
    }

    const sample = await RetentionSample.create({
      batchId: batch._id,
      batchNo: batch.batchNo,
      productId: batch.productId._id || batch.productId,
      productName: batch.productId.name || 'Product',
      qtyRetained: retainedQty,
      unit,
      storageLocation: storageLocation || 'QC Retention Shelf A',
      retainedBy: req.user ? req.user.id : null,
      retainedByName: req.user ? req.user.name : 'QC Chemist',
      retainedAt: new Date(),
      retentionUntil: finalRetentionUntil,
      status: 'stored'
    });

    if (req.io) {
      req.io.emit('retention_sample_updated', { type: 'created', id: sample._id });
    }

    res.status(201).json(sample);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the retention sample request' });
  }
});

// GET /api/retention-samples/due-for-disposal — List samples reaching 3-year expiration/disposal date
router.get('/due-for-disposal', authorize('manufacturing:view'), async (req, res) => {
  try {
    const dueList = await RetentionSample.find({
      retentionUntil: { $lte: new Date() },
      status: 'stored'
    }).sort({ retentionUntil: 1 }).lean();
    res.json(dueList);
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// PATCH /api/retention-samples/:id/dispose — Mark reference sample as disposed with method & witness
router.patch('/:id/dispose', authorize('manufacturing:edit'), idempotency, validate(retentionSchemas.dispose), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'A valid retention sample identifier is required' });
    }
    const disposalMethod = typeof req.body?.disposalMethod === 'string' ? req.body.disposalMethod.trim().toLowerCase() : 'autoclaving';
    const witnessedBy = typeof req.body?.witnessedBy === 'string' ? req.body.witnessedBy.trim() : '';
    const disposalNotes = typeof req.body?.disposalNotes === 'string' ? req.body.disposalNotes.trim() : '';
    const actorId = req.user?.id || req.user?._id;
    const actorName = req.user?.name || req.user?.email;
    if (!['autoclaving', 'incineration', 'chemical_disinfection', 'other'].includes(disposalMethod) ||
        !witnessedBy || witnessedBy.length > 200 || disposalNotes.length < 10 || disposalNotes.length > 2000) {
      return res.status(400).json({ error: 'A supported disposal method, named witness and substantive disposal notes (10–2000 characters) are required', code: 'RETENTION_DISPOSAL_EVIDENCE_REQUIRED' });
    }
    if (!actorId || !actorName) {
      return res.status(403).json({ error: 'Authenticated disposal officer identity is required' });
    }

    const sample = await RetentionSample.findById(req.params.id);
    if (!sample) return res.status(404).json({ error: 'Retention sample record not found' });
    const now = new Date();
    if (sample.status !== 'stored') {
      return res.status(409).json({ error: 'Only a stored retention sample can be disposed', code: 'RETENTION_SAMPLE_NOT_STORED' });
    }
    if (!sample.retentionUntil || new Date(sample.retentionUntil) > now) {
      return res.status(409).json({ error: 'Retention period has not expired; disposal is not yet permitted', code: 'RETENTION_PERIOD_ACTIVE' });
    }

    const updated = await RetentionSample.findOneAndUpdate(
      { _id: sample._id, status: 'stored', retentionUntil: { $lte: now } },
      { $set: {
        status: 'disposed',
        disposedAt: now,
        disposedBy: actorId,
        disposedByName: actorName,
        disposalMethod,
        witnessedBy,
        disposalNotes
      } },
      { new: true, runValidators: true }
    );
    if (!updated) {
      return res.status(409).json({ error: 'Retention sample was changed concurrently; reload before retrying', code: 'RETENTION_DISPOSAL_CONFLICT' });
    }

    if (req.io) req.io.emit('retention_sample_updated', { type: 'disposed', id: updated._id });
    return res.json(updated);
  } catch (err) {
    return respondWithError(res, err, req, { message: 'Unable to complete the retention sample request' });
  }
});

module.exports = router;
