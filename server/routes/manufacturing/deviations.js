const express = require('express');
const { z } = require('zod');
const DeviationCapa = require('../../models/DeviationCapa');
const BatchProduction = require('../../models/BatchProduction');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { validate } = require('../../middleware/validate');
const schemas = require('../../validation/schemas');
const { generateAtomicDocumentNumber } = require('../../utils/documentCounter');
const { sendInternalError } = require('../../utils/sendInternalError');
const { respondWithError } = require('../../utils/httpErrors');

const deviationSchemas = {
  signoff: z.object({
    status: z.string().optional(),
    rootCause: z.string().optional(),
    correctiveAction: z.string().optional(),
    preventiveAction: z.string().optional(),
  }).passthrough().default({}),
  verifyClosure: z.object({
    effectivenessCheck: z.string().optional(),
    effectivenessEvidenceRef: z.string().optional(),
  }).passthrough().default({}),
};

const router = express.Router();

// GET /api/manufacturing/deviations — List deviations with filters
router.get('/', authorize('manufacturing:view'), async (req, res) => {
  try {
    const allowedKeys = new Set(['batchId', 'deviationType', 'status', 'page', 'limit']);
    const unsupportedKey = Object.keys(req.query).find(key => !allowedKeys.has(key));
    if (unsupportedKey) return res.status(400).json({ error: `Unsupported deviation filter: ${unsupportedKey}`, code: 'INVALID_DEVIATION_FILTER' });
    const { batchId, deviationType, status } = req.query;
    const filter = {};
    if (batchId !== undefined) {
      if (typeof batchId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(batchId) || !require('mongoose').Types.ObjectId.isValid(batchId)) {
        return res.status(400).json({ error: 'Invalid batchId filter', code: 'INVALID_DEVIATION_BATCH' });
      }
      filter.batchId = batchId;
    }
    if (deviationType !== undefined) {
      if (typeof deviationType !== 'string' || !['qc_failure', 'abnormal_loss', 'equipment_breakdown', 'temp_excursion', 'material_mismatch', 'customer_complaint_cluster', 'other'].includes(deviationType)) {
        return res.status(400).json({ error: 'Invalid deviation type filter', code: 'INVALID_DEVIATION_TYPE' });
      }
      filter.deviationType = deviationType;
    }
    if (status !== undefined && status !== 'all') {
      if (typeof status !== 'string' || !['open', 'under_investigation', 'capa_assigned', 'resolved', 'closed'].includes(status)) {
        return res.status(400).json({ error: 'Invalid deviation status filter', code: 'INVALID_DEVIATION_STATUS' });
      }
      filter.status = status;
    }
    const paginated = req.query.page !== undefined || req.query.limit !== undefined;
    let page = 1, limit = 50;
    if (paginated) {
      const pageValue = req.query.page === undefined ? '1' : req.query.page;
      const limitValue = req.query.limit === undefined ? '50' : req.query.limit;
      if (typeof pageValue !== 'string' || !/^[1-9]\d*$/.test(pageValue) ||
          typeof limitValue !== 'string' || !/^[1-9]\d*$/.test(limitValue) ||
          !Number.isSafeInteger(Number(pageValue)) || !Number.isSafeInteger(Number(limitValue)) || Number(limitValue) > 100) {
        return res.status(400).json({ error: 'page and limit must be positive integers; limit cannot exceed 100', code: 'INVALID_DEVIATION_PAGINATION' });
      }
      page = Number(pageValue); limit = Number(limitValue);
    }
    let query = DeviationCapa.find(filter).sort({ createdAt: -1 });
    if (!paginated) return res.json(await query.lean());
    const [list, total] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit).lean(),
      DeviationCapa.countDocuments(filter)
    ]);
    res.json({ items: list, total, page, limit, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    sendInternalError(err, req, res);
  }
});

// POST /api/manufacturing/deviations — Report new Batch Deviation
router.post('/', authorize('manufacturing:edit'), validate(schemas.deviationCapaSchema), idempotency, async (req, res) => {
  try {
    const { batchId, deviationType, description, rootCause, correctiveAction, preventiveAction, stageId, stageName } = req.body;

    const batch = await BatchProduction.findOne({ _id: { $eq: batchId } });
    if (!batch) return res.status(404).json({ error: 'Batch not found' });

    const deviationNo = await generateAtomicDocumentNumber('deviationNo_DEV', 'DEV-', 5);

    const dev = await DeviationCapa.create({
      deviationNo,
      batchId: batch._id,
      batchNo: batch.batchNo,
      stageId: stageId || '',
      stageName: stageName || '',
      deviationType,
      description,
      rootCause: rootCause || '',
      correctiveAction: correctiveAction || '',
      preventiveAction: preventiveAction || '',
      status: 'open',
      reportedBy: req.user && req.user.name ? req.user.name : '',
      reportedByUser: req.user && req.user.id ? req.user.id : null
    });

    if (req.io) {
      req.io.emit('deviation_updated', { type: 'created', id: dev._id });
    }

    res.status(201).json(dev);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the deviation request' });
  }
});

// PUT /api/manufacturing/deviations/:id/signoff — Resolve and Sign Off Deviation CAPA
router.put('/:id/signoff', authorize('manufacturing:edit'), idempotency, validate(deviationSchemas.signoff), async (req, res) => {
  try {
    const { status = 'resolved', rootCause, correctiveAction, preventiveAction } = req.body || {};
    const dev = await DeviationCapa.findById(req.params.id);
    if (!dev) return res.status(404).json({ error: 'Deviation record not found' });
    if (!req.user || !req.user.id || !req.user.name) {
      return res.status(401).json({ error: 'Authenticated CAPA investigator identity is required' });
    }
    if (!['under_investigation', 'capa_assigned', 'resolved'].includes(status)) {
      return res.status(409).json({ error: 'A deviation cannot be closed or reopened through investigator signoff; use the independent closure verification workflow' });
    }
    if (['closed'].includes(dev.status)) {
      return res.status(409).json({ error: 'Closed deviation records are immutable; create a linked follow-up deviation for new findings' });
    }
    if (dev.reportedByUser && String(dev.reportedByUser) === String(req.user.id) && status === 'resolved') {
      return res.status(409).json({ error: 'Independent CAPA resolution signoff is required; the reporter cannot sign off their own deviation' });
    }
    const nextRootCause = rootCause === undefined ? String(dev.rootCause || '') : String(rootCause).trim();
    const nextCorrectiveAction = correctiveAction === undefined ? String(dev.correctiveAction || '') : String(correctiveAction).trim();
    const nextPreventiveAction = preventiveAction === undefined ? String(dev.preventiveAction || '') : String(preventiveAction).trim();
    if ([nextRootCause, nextCorrectiveAction, nextPreventiveAction].some(value => value.length > 2000)) {
      return res.status(400).json({ error: 'CAPA investigation fields must not exceed 2000 characters' });
    }
    if (status === 'resolved') {
      if (!nextRootCause.trim() || !nextCorrectiveAction.trim() || !nextPreventiveAction.trim()) {
        return res.status(400).json({ error: 'Root cause, corrective action and preventive action are required before CAPA resolution' });
      }
      if (dev.signedOffBy && String(dev.signedOffBy) !== String(req.user.id)) {
        return res.status(409).json({ error: 'CAPA resolution has already been signed by another investigator' });
      }
    }
    const update = { status, rootCause: nextRootCause, correctiveAction: nextCorrectiveAction, preventiveAction: nextPreventiveAction };
    if (status === 'resolved') {
      update.signedOffBy = req.user.id;
      update.signedOffByName = req.user.name;
      update.signedOffAt = new Date();
    }
    // Compare-and-set against the observed version so simultaneous investigator
    // updates or signoffs cannot silently overwrite each other.
    const updated = await DeviationCapa.findOneAndUpdate(
      { _id: dev._id, status: dev.status, updatedAt: dev.updatedAt, signedOffBy: dev.signedOffBy || null },
      { $set: update },
      { returnDocument: 'after', runValidators: true }
    );
    if (!updated) return res.status(409).json({ error: 'Deviation changed during CAPA signoff; reload and retry', code: 'CAPA_CONCURRENT_UPDATE' });
    if (req.io) req.io.emit('deviation_updated', { type: status === 'resolved' ? 'resolved' : 'investigation_updated', id: dev._id });
    res.json(updated);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the deviation request' });
  }
});

// PATCH /api/manufacturing/deviations/:id/verify-closure — independent CAPA effectiveness verification and closure.
router.patch('/:id/verify-closure', authorize('manufacturing:edit'), idempotency, validate(deviationSchemas.verifyClosure), async (req, res) => {
  try {
    const { effectivenessCheck, effectivenessEvidenceRef } = req.body || {};
    const dev = await DeviationCapa.findById(req.params.id);
    if (!dev) return res.status(404).json({ error: 'Deviation record not found' });
    if (!req.user || !req.user.id || !req.user.name) {
      return res.status(401).json({ error: 'Authenticated independent CAPA verifier identity is required' });
    }
    if (dev.status !== 'resolved' || !dev.signedOffBy || !dev.signedOffAt) {
      return res.status(409).json({ error: 'CAPA must be fully investigated and independently signed as resolved before closure verification' });
    }
    if (String(dev.signedOffBy) === String(req.user.id) ||
      (dev.reportedByUser && String(dev.reportedByUser) === String(req.user.id))) {
      return res.status(409).json({ error: 'Independent CAPA effectiveness verification is required; reporter and resolution signatory cannot verify closure' });
    }
    if (!String(effectivenessCheck || '').trim() || !String(effectivenessEvidenceRef || '').trim()) {
      return res.status(400).json({ error: 'Effectiveness check outcome and supporting evidence reference are required before closure' });
    }
    const check = String(effectivenessCheck).trim();
    const evidenceRef = String(effectivenessEvidenceRef).trim();
    if (check.length > 2000 || evidenceRef.length > 500) {
      return res.status(400).json({ error: 'Effectiveness check must not exceed 2000 characters and evidence reference must not exceed 500 characters' });
    }
    const now = new Date();
    const updated = await DeviationCapa.findOneAndUpdate(
      { _id: dev._id, status: 'resolved', signedOffBy: dev.signedOffBy, signedOffAt: dev.signedOffAt, updatedAt: dev.updatedAt },
      { $set: {
        effectivenessCheck: check, effectivenessEvidenceRef: evidenceRef,
        closureVerifiedBy: req.user.id, closureVerifiedByName: req.user.name,
        closureVerifiedAt: now, closedAt: now, status: 'closed'
      } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!updated) return res.status(409).json({ error: 'CAPA changed during closure verification; reload and retry', code: 'CAPA_CONCURRENT_CLOSURE' });
    if (req.io) req.io.emit('deviation_updated', { type: 'closed', id: dev._id });
    res.json(updated);
  } catch (err) {
    respondWithError(res, err, req, { message: 'Unable to complete the deviation request' });
  }
});

module.exports = router;
