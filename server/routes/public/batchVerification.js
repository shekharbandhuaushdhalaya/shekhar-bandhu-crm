const express = require('express');
const BatchProduction = require('../../models/BatchProduction');
const Product = require('../../models/Product');
const SystemSettings = require('../../models/SystemSettings');
const Recall = require('../../models/Recall');
const { hashBatchVerificationToken } = require('../../services/batchVerificationQr');
const { sendInternalError } = require('../../utils/sendInternalError');
const router = express.Router();

// Mounted behind publicTenant: every lookup is scoped to the configured public firm.
router.get('/:token', async (req, res) => {
  try {
    const token = String(req.params.token || '');
    if (!/^[a-f0-9]{64}$/i.test(token)) return res.status(404).json({ error: 'Batch verification record not found' });
    const tokenHash = hashBatchVerificationToken(token);
    const batch = await BatchProduction.findOne({ 'batchVerification.tokenHash': tokenHash })
      .select('batchNo productId status qcStatus qcApprovedByUser qcApprovedAt releasedBy releasedAt mfgDate expiryDate batchVerification.revokedAt recallHold.active').lean();
    if (!batch) return res.status(404).json({ error: 'Batch verification record not found' });
    const [product, settings, recall] = await Promise.all([
      Product.findById(batch.productId).select('name sku category description disease ingredients suggestedDosage benefits size mrp').lean(),
      SystemSettings.findOne().select('firmName firmAddress manufacturingLicenseNo').lean(),
      Recall.findOne({ batchNo: batch.batchNo }).select('recallNo').lean()
    ]);
    const now = new Date();
    await BatchProduction.updateOne({ _id: batch._id, 'batchVerification.tokenHash': tokenHash }, {
      $inc: { 'batchVerification.scanCount': 1 },
      $set: { 'batchVerification.lastScannedAt': now }
    }, { timestamps: false });
    let verificationStatus = 'NOT_RELEASED';
    let message = 'This batch does not currently have an active market-release approval.';
    if (batch.batchVerification && batch.batchVerification.revokedAt) {
      verificationStatus = 'REVOKED';
      message = 'This batch verification QR has been revoked. Do not rely on this label.';
    } else if (recall) {
      verificationStatus = 'RECALLED';
      message = 'A recall record exists for this batch. Do not use; contact the manufacturer.';
    } else if (batch.recallHold && batch.recallHold.active) {
      verificationStatus = 'HELD';
      message = 'This batch is on hold and must not be used. Contact the manufacturer.';
    } else if (batch.qcStatus === 'rejected') {
      verificationStatus = 'REJECTED';
      message = 'This batch did not pass quality control and has not been released.';
    } else if (!batch.expiryDate || !Number.isFinite(new Date(batch.expiryDate).getTime())) {
      verificationStatus = 'EXPIRY_UNKNOWN';
      message = 'The batch has no valid recorded expiry date. Do not use this medicine until the manufacturer confirms its status.';
    } else if (new Date(batch.expiryDate) <= now) {
      verificationStatus = 'EXPIRED';
      message = 'The recorded expiry date has passed. Do not use this medicine.';
    } else if (batch.status === 'completed' && batch.qcStatus === 'approved' &&
      batch.qcApprovedByUser && batch.qcApprovedAt && batch.releasedBy && batch.releasedAt) {
      verificationStatus = 'VERIFIED';
      message = 'The batch has recorded independent QC approval and market release.';
    }
    res.set('Cache-Control', 'no-store');
    return res.json({
      verificationStatus, verified: verificationStatus === 'VERIFIED', message,
      medicine: {
        name: product ? product.name || null : null,
        sku: product ? product.sku || null : null,
        category: product ? product.category || null : null,
        description: product ? product.description || null : null,
        indications: product ? product.disease || null : null,
        benefits: product ? product.benefits || null : null,
        suggestedDosage: product ? product.suggestedDosage || null : null,
        ingredients: product ? product.ingredients || null : null,
        packSize: product ? product.size || null : null,
        mrp: product && Number.isFinite(Number(product.mrp)) ? Number(product.mrp) : null
      },
      batch: { batchNo: batch.batchNo, manufacturingDate: batch.mfgDate || null, expiryDate: batch.expiryDate || null },
      manufacturer: {
        name: settings ? settings.firmName || null : null,
        address: settings ? settings.firmAddress || null : null,
        manufacturingLicenseNo: settings ? settings.manufacturingLicenseNo || null : null
      }
    });
  } catch {
    return sendInternalError(new Error('Batch verification is temporarily unavailable'), req, res, { message: 'Batch verification is temporarily unavailable' });
  }
});
module.exports = router;
