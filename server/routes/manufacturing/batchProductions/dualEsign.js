const express = require('express');
const BatchProduction = require('../../../models/BatchProduction');
const { authorize } = require('../../../middleware/authorize');
const bpSchemas = require('../../../validation/batchProductionSchemas');
const { getRolePermissions } = require('../../../middleware/authorize');
const { hasPermission } = require('../../../utils/permissions');
const idempotency = require('../../../middleware/requiredIdempotency');
const logger = require('../../../utils/logger');
const { sendInternalError } = require('../../../utils/sendInternalError');
const { validate } = require('../../../middleware/validate');

const router = express.Router();

// ─── Controlled two-person electronic signature for critical BMR stages ───
router.post('/:id/stages/:stageIndex/dual-esign', authorize('manufacturing:edit'), idempotency, validate(bpSchemas.dualEsign), async (req, res) => {
  try {
    const crypto = require('crypto');
    const AuditLog = require('../../../models/AuditLog');
    const { role, comments } = req.body || {};
    if (!/^[a-f0-9]{24}$/i.test(String(req.params.id || ''))) {
      return res.status(400).json({ error: 'A valid batch identifier is required', code: 'INVALID_BATCH_ID' });
    }
    const idx = Number(req.params.stageIndex);
    if (!Number.isInteger(idx) || idx < 0) return res.status(400).json({ error: 'Invalid BMR stage index' });
    if (!req.user?.id) return res.status(401).json({ error: 'Authenticated user is required for electronic signature' });
    if (!['chemist', 'qa'].includes(role)) return res.status(400).json({ error: 'role must be chemist or qa' });
    if (comments !== undefined && (typeof comments !== 'string' || comments.length > 1000)) {
      return res.status(400).json({ error: 'Signature comments must be text of at most 1000 characters', code: 'INVALID_ESIGN_COMMENTS' });
    }

    const batch = await BatchProduction.findById(req.params.id);
    if (!batch) return res.status(404).json({ error: 'Batch production record not found' });
    if (['cancelled', 'rejected'].includes(batch.status) || batch.releasedBy) {
      return res.status(409).json({ error: 'A cancelled, rejected or released batch cannot be signed', code: 'BMR_BATCH_NOT_SIGNABLE' });
    }
    if (role === 'qa') {
      // The signer role comes from the request, so the QA signature must be backed by the QA verification permission.
      const signerPermissions = await getRolePermissions(req.user.firmRole || req.user.role, req.user.firmId);
      if (!signerPermissions.includes('*') && !hasPermission(signerPermissions, 'manufacturing:verify')) {
        return res.status(403).json({ error: 'The QA signature requires the manufacturing verification permission', code: 'BMR_QA_SIGNATURE_FORBIDDEN' });
      }
    }
    if (idx >= batch.stages.length) return res.status(400).json({ error: 'Invalid BMR stage index' });
    if (!batch.updatedAt) return res.status(409).json({ error: 'Batch must have a persisted version before signing', code: 'BMR_SIGNATURE_VERSION_REQUIRED' });

    const stage = batch.stages[idx];
    const now = new Date();
    const userId = req.user.id;
    const userName = req.user.name || req.user.email || 'Authenticated User';
    const payload = `${batch._id}:${batch.batchNo}:${stage.name}:${role}:${userId}:${now.toISOString()}`;
    const hash = crypto.createHash('sha256').update(payload).digest('hex');
    const signature = { userId, userName, signedAt: now, signatureHash: hash, comments: comments || '' };
    const set = {};
    if (role === 'chemist') {
      if (stage.chemistSignature?.userId) return res.status(409).json({ error: 'A chemist signature is already recorded for this stage', code: 'BMR_CHEMIST_SIGNATURE_EXISTS' });
      if (stage.qaSignature?.userId && String(stage.qaSignature.userId) === String(userId)) return res.status(400).json({ error: 'The same user cannot perform both BMR signatures' });
      set[`stages.${idx}.chemistSignature`] = signature;
    } else {
      if (!stage.chemistSignature?.userId) return res.status(400).json({ error: 'Manufacturing Chemist signature is required before QA signature' });
      if (stage.qaSignature?.userId) return res.status(409).json({ error: 'A QA signature is already recorded for this stage', code: 'BMR_QA_SIGNATURE_EXISTS' });
      if (String(stage.chemistSignature.userId) === String(userId)) return res.status(400).json({ error: 'The same user cannot perform both BMR signatures' });
      set[`stages.${idx}.qaSignature`] = signature;
      set[`stages.${idx}.isDualSigned`] = true;
      set[`stages.${idx}.status`] = 'completed';
      set[`stages.${idx}.completedAt`] = now;
      set[`stages.${idx}.verifiedBy`] = userId;
      set[`stages.${idx}.verifiedByName`] = userName;
      set[`stages.${idx}.verifiedAt`] = now;
    }

    const signedBatch = await BatchProduction.findOneAndUpdate(
      { _id: batch._id, updatedAt: batch.updatedAt },
      { $set: set },
      { returnDocument: 'after', runValidators: true }
    );
    if (!signedBatch) {
      return res.status(409).json({ error: 'BMR stage changed concurrently; reload the stage before signing', code: 'BMR_SIGNATURE_CONCURRENT_UPDATE' });
    }
    const signedStage = signedBatch.stages[idx];
    let auditRecorded = true;
    try {
      await AuditLog.create({
        action: `BMR_STAGE_${role.toUpperCase()}_ESIGN`,
        description: `${role} electronic signature recorded for batch ${signedBatch.batchNo}, stage '${signedStage.name}'`,
        resource: 'BatchProduction',
        resourceId: String(signedBatch._id),
        userId,
        userName,
        userEmail: req.user.email || '',
        details: { stageIndex: idx, stageName: signedStage.name, role, signatureHash: hash, signedAt: now.toISOString() }
      });
    } catch (auditError) {
      // The signature and its hash are already stored on the stage; surface the audit failure instead of hiding it.
      auditRecorded = false;
      logger.error('BMR e-signature audit record failed:', auditError);
    }
    res.json({ success: true, auditRecorded, stage: signedStage, message: role === 'chemist' ? 'Manufacturing Chemist signature recorded. QA signature is still required.' : `QA signature recorded. Stage '${signedStage.name}' is now dual-signed.` });
  } catch (e) { sendInternalError(e, req, res, { code: e.code || 'BMR_SIGNATURE_FAILED' }); }
});

module.exports = router;
