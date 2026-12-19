const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const mongoose = require('mongoose');
const BatchProduction = require('../../models/BatchProduction');
const InventoryEntry = require('../../models/InventoryEntry');
const SerializedPack = require('../../models/SerializedPack');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/requiredIdempotency');
const { getFirmId } = require('../../utils/tenantContext');
const config = require('../../src/config');
const { logAction } = require('../../utils/auditLogger');
const { derivePackVerificationToken, hashPackVerificationToken, renderPackVerificationQr } = require('../../services/packSerialisation');
const { sendInternalError } = require('../../utils/sendInternalError');
const packRevokeSchemas = {
  revoke: z.object({
    reason: z.string().optional(),
  }).passthrough().default({}),
};

const router = express.Router();
const MAX_PACKS_PER_BATCH = 50000;
const validId = value => mongoose.Types.ObjectId.isValid(String(value || '')) && String(value).length === 24;

function allowedProductIds(batch) {
  const ids = new Set([String(batch.productId && batch.productId._id ? batch.productId._id : batch.productId)]);
  for (const row of [...(batch.plannedYields || []), ...(batch.yields || [])]) {
    const id = row.productId && row.productId._id ? row.productId._id : row.productId;
    if (id) ids.add(String(id));
  }
  return ids;
}

router.post('/:batchId/pack-serialisation/generate', authorize('manufacturing:release'), idempotency, async (req, res) => {
  try {
    const { batchId } = req.params;
    if (!validId(batchId)) return res.status(400).json({ error: 'A valid batch identifier is required', code: 'INVALID_BATCH_ID' });
    if (!getFirmId()) return res.status(403).json({ error: 'Tenant context is required', code: 'TENANT_CONTEXT_REQUIRED' });
    if (!config.jwtSecret || !config.publicAppUrl) return res.status(503).json({ error: 'Pack QR signing and public URL configuration is required', code: 'PACK_QR_CONFIGURATION_REQUIRED' });
    const batch = await BatchProduction.findById(batchId)
      .select('batchNo productId plannedYields yields status qcStatus qcApprovedByUser qcApprovedAt releasedBy releasedAt expiryDate batchVerification.revokedAt').lean();
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });
    if (batch.status !== 'completed' || batch.qcStatus !== 'approved' || !batch.qcApprovedByUser || !batch.qcApprovedAt || !batch.releasedBy || !batch.releasedAt) {
      return res.status(409).json({ error: 'Pack serials require independent QC approval and market release', code: 'PACK_SERIALISATION_RELEASE_REQUIRED' });
    }
    if (batch.batchVerification && batch.batchVerification.revokedAt) return res.status(409).json({ error: 'Parent batch QR is revoked', code: 'BATCH_QR_REVOKED' });
    if (batch.expiryDate && new Date(batch.expiryDate) <= new Date()) return res.status(409).json({ error: 'Expired batches cannot receive new pack serials', code: 'BATCH_EXPIRED' });

    const allowed = allowedProductIds(batch);
    // Backfill older stock receipts that predate productionBatchId linkage. Exact batch-number
    // and product/yield matching plus the parent's release evidence are required.
    const legacyLink = await InventoryEntry.updateMany({
      batchNo: batch.batchNo,
      productId: { $in: Array.from(allowed) },
      $or: [{ productionBatchId: null }, { productionBatchId: { $exists: false } }]
    }, {
      $set: {
        productionBatchId: batch._id,
        marketReleased: true,
        marketReleasedAt: batch.releasedAt,
        marketReleasedBy: batch.releasedBy
      }
    });
    if (legacyLink && legacyLink.modifiedCount) {
      await logAction({
        action: 'PACK_SERIALISATION_STOCK_LINKED',
        description: 'Linked legacy finished-goods stock to its released production batch for pack serialisation',
        details: { batchId: String(batch._id), batchNo: batch.batchNo, modifiedCount: legacyLink.modifiedCount },
        req
      });
    }
    const entries = await InventoryEntry.find({
      productionBatchId: batch._id, marketReleased: true, qtyBoxes: { $gt: 0 }
    }).select('_id productId qtyBoxes packing').lean();
    if (!entries.length) return res.status(409).json({ error: 'No market-released finished stock is linked to this batch', code: 'RELEASED_STOCK_NOT_FOUND' });
    let expectedPackCount = 0;
    for (const entry of entries) {
      const boxes = Number(entry.qtyBoxes);
      const unitsPerBox = Number(entry.packing);
      const count = boxes * unitsPerBox;
      if (!allowed.has(String(entry.productId))) return res.status(409).json({ error: 'Finished stock product is outside the batch yield definition', code: 'BATCH_PRODUCT_MISMATCH' });
      if (!Number.isSafeInteger(boxes) || boxes <= 0 || !Number.isSafeInteger(unitsPerBox) || unitsPerBox <= 0 || !Number.isSafeInteger(count)) {
        return res.status(409).json({ error: 'Stock boxes and units per box must produce a positive whole pack count', code: 'INVALID_PACK_QUANTITY' });
      }
      expectedPackCount += count;
      if (expectedPackCount > MAX_PACKS_PER_BATCH) return res.status(413).json({ error: 'Batch exceeds the 50000-pack generation limit', code: 'PACK_SERIALISATION_LIMIT' });
    }

    const firmId = String(getFirmId());
    const now = new Date();
    const operations = [];
    for (const entry of entries) {
      const count = Number(entry.qtyBoxes) * Number(entry.packing);
      for (let packIndex = 1; packIndex <= count; packIndex += 1) {
        const packId = new mongoose.Types.ObjectId();
        const token = derivePackVerificationToken({ firmId, batchId: String(batch._id), packId: String(packId), secret: config.jwtSecret });
        operations.push({ updateOne: {
          filter: { inventoryEntryId: entry._id, packIndex },
          update: { $setOnInsert: {
            _id: packId, batchId: batch._id, inventoryEntryId: entry._id, productId: entry.productId,
            packIndex, serial: 'PK-' + packId.toString().slice(-12).toUpperCase(), batchNo: batch.batchNo,
            tokenHash: hashPackVerificationToken(token), status: 'active', issuedAt: now,
            createdBy: req.user && (req.user.id || req.user._id) ? (req.user.id || req.user._id) : null
          } },
          upsert: true
        } });
      }
    }
    const result = await SerializedPack.bulkWrite(operations, { ordered: false });
    const total = await SerializedPack.countDocuments({ batchId: batch._id });
    req.io?.emit('mfg_pack_serials_generated', { batchId: String(batch._id), batchNo: batch.batchNo, inserted: result.upsertedCount || 0, total });
    return res.json({ batchId: String(batch._id), batchNo: batch.batchNo, inserted: result.upsertedCount || 0, total, sourceStockRows: entries.length, expectedPackCount });
  } catch (err) {
    if (err && err.code === 11000) return res.status(409).json({ error: 'A concurrent serialisation request conflicted; reload the serial list', code: 'PACK_SERIALISATION_CONFLICT' });
    return sendInternalError(err, req, res, { message: 'Unable to generate pack serials', code: 'PACK_SERIALISATION_FAILED' });
  }
});

router.get('/:batchId/pack-serialisation', authorize('manufacturing:view'), async (req, res) => {
  try {
    const { batchId } = req.params;
    if (!validId(batchId)) return res.status(400).json({ error: 'A valid batch identifier is required', code: 'INVALID_BATCH_ID' });
    const page = Number(req.query.page === undefined ? 1 : req.query.page);
    const limit = Number(req.query.limit === undefined ? 50 : req.query.limit);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      return res.status(400).json({ error: 'page must be positive and limit must be 1–100', code: 'INVALID_PAGINATION' });
    }
    const batch = await BatchProduction.findById(batchId).select('batchNo').lean();
    if (!batch) return res.status(404).json({ error: 'Batch production run not found' });
    const filter = { batchId: batch._id };
    const [items, total] = await Promise.all([
      SerializedPack.find(filter).select('+tokenHash').sort({ createdAt: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      SerializedPack.countDocuments(filter)
    ]);
    const firmId = String(getFirmId() || '');
    const labels = [];
    for (const item of items) {
      const token = derivePackVerificationToken({ firmId, batchId: String(item.batchId), packId: String(item._id), secret: config.jwtSecret });
      if (item.tokenHash !== hashPackVerificationToken(token)) return res.status(409).json({ error: 'Pack signing secret changed; existing QR identities cannot be re-rendered', code: 'PACK_QR_SECRET_MISMATCH' });
      const qr = item.status === 'active' ? await renderPackVerificationQr({ firmId, batchId: String(item.batchId), packId: String(item._id) }) : null;
      labels.push({ id: String(item._id), serial: item.serial, batchNo: item.batchNo, status: item.status, issuedAt: item.issuedAt,
        scanCount: Number(item.scanCount || 0), lastScannedAt: item.lastScannedAt || null,
        verifyUrl: qr ? qr.verifyUrl : null, qrImageDataUrl: qr ? qr.qrImageDataUrl : null });
    }
    res.set('Cache-Control', 'no-store');
    return res.json({ batchId: String(batch._id), batchNo: batch.batchNo, items: labels, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) });
  } catch (_) {
    return sendInternalError(_, req, res, { message: 'Unable to load pack serial labels', code: 'PACK_SERIALISATION_READ_FAILED' });
  }
});

router.patch('/:batchId/pack-serialisation/:packId/revoke', authorize('manufacturing:release'), idempotency, validate(packRevokeSchemas.revoke), async (req, res) => {
  try {
    if (!validId(req.params.batchId) || !validId(req.params.packId)) return res.status(400).json({ error: 'Valid batch and pack identifiers are required', code: 'INVALID_PACK_ID' });
    const reason = String(req.body && req.body.reason || '').trim();
    if (reason.length < 10 || reason.length > 500) return res.status(400).json({ error: 'Revocation reason must be 10–500 characters', code: 'PACK_REVOCATION_REASON_REQUIRED' });
    const userId = req.user && (req.user.id || req.user._id);
    if (!userId || !req.user.name) return res.status(401).json({ error: 'Authenticated QA releaser identity is required' });
    const updated = await SerializedPack.findOneAndUpdate(
      { _id: req.params.packId, batchId: req.params.batchId, status: 'active' },
      { $set: { status: 'revoked', revokedAt: new Date(), revokedBy: userId, revocationReason: reason } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!updated) return res.status(409).json({ error: 'Active pack serial not found or already revoked', code: 'PACK_REVOCATION_CONFLICT' });
    req.io?.emit('mfg_pack_serial_revoked', { batchId: String(updated.batchId), serial: updated.serial, revokedAt: updated.revokedAt });
    return res.json({ success: true, serial: updated.serial, revokedAt: updated.revokedAt });
  } catch (_) {
    return sendInternalError(_, req, res, { message: 'Unable to revoke pack serial', code: 'PACK_REVOCATION_FAILED' });
  }
});
module.exports = router;
