const express = require('express');
const { sendInternalError } = require('../../../utils/sendInternalError');
const BatchProduction = require('../../../models/BatchProduction');
const idempotency = require('../../../middleware/requiredIdempotency');
const { authorize } = require('../../../middleware/authorize');
const { validate } = require('../../../middleware/validate');
const bpSchemas = require('../../../validation/batchProductionSchemas');

const router = express.Router();

 // Permanently revoke an issued public batch QR after a controlled QA decision.
router.patch('/:id/batch-qr/revoke', authorize('manufacturing:release'), idempotency, validate(bpSchemas.qrRevoke), async (req, res) => {
  try {
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 10 || reason.length > 500) return res.status(400).json({ error: 'A revocation reason of 10–500 characters is required', code: 'BATCH_QR_REVOCATION_REASON_REQUIRED' });
    if (!req.user?.id || !req.user?.name) return res.status(401).json({ error: 'Authenticated QA releaser identity is required' });
    const batch = await BatchProduction.findById(req.params.id).select('+batchVerification.tokenHash');
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });
    if (!batch.batchVerification?.tokenHash) return res.status(409).json({ error: 'No batch verification QR has been issued', code: 'BATCH_QR_NOT_ISSUED' });
    if (batch.batchVerification.revokedAt) return res.status(409).json({ error: 'Batch verification QR is already revoked', code: 'BATCH_QR_ALREADY_REVOKED' });
    const revokedAt = new Date();
    const updated = await BatchProduction.findOneAndUpdate({ _id: batch._id, updatedAt: batch.updatedAt, 'batchVerification.tokenHash': batch.batchVerification.tokenHash, 'batchVerification.revokedAt': null }, { $set: { 'batchVerification.revokedAt': revokedAt, 'batchVerification.revokedBy': req.user.id, 'batchVerification.revocationReason': reason } }, { returnDocument: 'after', runValidators: true });
    if (!updated) return res.status(409).json({ error: 'Batch QR changed concurrently; reload before retrying', code: 'BATCH_QR_REVOCATION_CONFLICT' });
    req.io?.emit('mfg_batch_qr_revoked', { batchNo: updated.batchNo, revokedAt });
    return res.json({ success: true, batchNo: updated.batchNo, revokedAt });
  } catch (err) {
    return sendInternalError(err, req, res, { message: 'Unable to revoke batch QR', code: 'BATCH_QR_REVOCATION_FAILED' });
  }
});

module.exports = router;
