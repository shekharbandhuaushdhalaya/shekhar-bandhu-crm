const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const IdempotencyKey = require('../../models/IdempotencyKey');
const { sendInternalError } = require('../../utils/sendInternalError');

const reconciliationSchemas = {
  resolve: z.object({
    outcome: z.string().optional(),
    reason: z.string().optional(),
    reference: z.string().optional(),
  }).passthrough().default({}),
};

const router = express.Router();

function requireFirmAdmin(req, res, next) {
  const role = String(req.user?.firmRole || req.user?.role || '').toLowerCase();
  if (!['admin', 'owner'].includes(role)) {
    return res.status(403).json({ error: 'Only a firm administrator or owner can reconcile an uncertain request' });
  }
  return next();
}

function safeRecord(record) {
  return {
    id: String(record._id),
    key: record.key,
    method: record.method,
    path: record.path,
    status: record.status,
    processingStartedAt: record.processingStartedAt || record.createdAt,
    needsReviewAt: record.needsReviewAt || null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    resolvedAt: record.resolvedAt || null,
    resolvedByName: record.resolvedByName || '',
    resolvedOutcome: record.resolvedOutcome || null,
    resolutionReason: record.resolutionReason || '',
    resolutionReference: record.resolutionReference || ''
  };
}

router.get('/needs-review', requireFirmAdmin, async (req, res) => {
  try {
    const pageValue = req.query.page === undefined ? '1' : req.query.page;
    const limitValue = req.query.limit === undefined ? '25' : req.query.limit;
    if (typeof pageValue !== 'string' || !/^[1-9]\d*$/.test(pageValue) ||
        typeof limitValue !== 'string' || !/^[1-9]\d*$/.test(limitValue)) {
      return res.status(400).json({ error: 'page and limit must be positive integers', code: 'INVALID_PAGINATION' });
    }
    const page = Number(pageValue);
    const limit = Number(limitValue);
    if (!Number.isSafeInteger(page) || !Number.isSafeInteger(limit) || limit > 100) {
      return res.status(400).json({ error: 'page must be safe and limit cannot exceed 100', code: 'INVALID_PAGINATION' });
    }
    const filter = { status: 'needs_review' };
    const [records, total] = await Promise.all([
      IdempotencyKey.find(filter).sort({ needsReviewAt: 1, createdAt: 1 })
        .skip((page - 1) * limit).limit(limit)
        .select('key method path status processingStartedAt needsReviewAt createdAt updatedAt resolvedAt resolvedByName resolvedOutcome resolutionReason resolutionReference')
        .lean(),
      IdempotencyKey.countDocuments(filter)
    ]);
    res.json({ data: records.map(safeRecord), total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (error) {
    sendInternalError(error, req, res, { message: 'Unable to load uncertain request queue' });
  }
});

router.get('/:id', requireFirmAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid idempotency record identifier' });
    const record = await IdempotencyKey.findOne({ _id: req.params.id, status: { $in: ['needs_review', 'resolved_committed', 'resolved_not_committed'] } })
      .select('key method path status processingStartedAt needsReviewAt createdAt updatedAt resolvedAt resolvedByName resolvedOutcome resolutionReason resolutionReference')
      .lean();
    if (!record) return res.status(404).json({ error: 'Uncertain request record not found' });
    res.json(safeRecord(record));
  } catch (error) {
    sendInternalError(error, req, res, { message: 'Unable to load uncertain request record' });
  }
});

router.post('/:id/resolve', requireFirmAdmin, validate(reconciliationSchemas.resolve), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ error: 'Invalid idempotency record identifier' });
    const { outcome, reason, reference } = req.body || {};
    if (!['committed', 'not_committed'].includes(outcome)) {
      return res.status(400).json({ error: 'Choose whether the original business operation committed', code: 'INVALID_RESOLUTION_OUTCOME' });
    }
    if (typeof reason !== 'string' || reason.trim().length < 10 || reason.length > 1000) {
      return res.status(400).json({ error: 'A substantive resolution reason of 10–1000 characters is required', code: 'INVALID_RESOLUTION_REASON' });
    }
    if (typeof reference !== 'string' || reference.trim().length < 3 || reference.length > 200) {
      return res.status(400).json({ error: 'A reconciliation reference of 3–200 characters is required', code: 'INVALID_RESOLUTION_REFERENCE' });
    }
    const actorId = req.user?.id || req.user?._id;
    if (!actorId || !mongoose.Types.ObjectId.isValid(String(actorId))) {
      return res.status(403).json({ error: 'A valid authenticated operator identity is required' });
    }
    const resolvedAt = new Date();
    const record = await IdempotencyKey.findOneAndUpdate(
      { _id: req.params.id, status: 'needs_review' },
      { $set: {
        status: outcome === 'committed' ? 'resolved_committed' : 'resolved_not_committed',
        resolvedAt,
        resolvedBy: new mongoose.Types.ObjectId(String(actorId)),
        resolvedByName: String(req.user?.name || req.user?.email || 'Firm administrator').slice(0, 150),
        resolvedOutcome: outcome,
        resolutionReason: reason.trim(),
        resolutionReference: reference.trim()
      } },
      { returnDocument: 'after', runValidators: true }
    ).select('key method path status processingStartedAt needsReviewAt createdAt updatedAt resolvedAt resolvedByName resolvedOutcome resolutionReason resolutionReference').lean();
    if (!record) return res.status(409).json({ error: 'This request is no longer awaiting review; refresh the queue before acting', code: 'IDEMPOTENCY_REVIEW_ALREADY_RESOLVED' });
    res.json({ message: 'Uncertain request reconciled. The original idempotency key remains permanently non-replayable.', record: safeRecord(record) });
  } catch (error) {
    sendInternalError(error, req, res, { message: 'Unable to resolve uncertain request' });
  }
});

module.exports = router;
