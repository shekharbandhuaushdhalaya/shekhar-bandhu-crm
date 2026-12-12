const express = require('express');
const SerializedPack = require('../../models/SerializedPack');
const BatchProduction = require('../../models/BatchProduction');
const Product = require('../../models/Product');
const SystemSettings = require('../../models/SystemSettings');
const Recall = require('../../models/Recall');
const { hashPackVerificationToken } = require('../../services/packSerialisation');
const { sendInternalError } = require('../../utils/sendInternalError');
const router = express.Router();

router.get('/:token', async (req, res) => {
  try {
    const token = String(req.params.token || '');
    if (!/^[a-f0-9]{64}$/i.test(token)) return res.status(404).json({ error: 'Pack verification record not found' });
    const tokenHash = hashPackVerificationToken(token);
    const pack = await SerializedPack.findOne({ tokenHash }).select('serial batchNo batchId productId status revokedAt scanCount').lean();
    if (!pack) return res.status(404).json({ error: 'Pack verification record not found' });
    const batch = await BatchProduction.findById(pack.batchId)
      .select('batchNo status qcStatus qcApprovedByUser qcApprovedAt releasedBy releasedAt mfgDate expiryDate batchVerification.revokedAt').lean();
    if (!batch) return res.status(404).json({ error: 'Pack verification record not found' });
    const [product, settings, recall] = await Promise.all([
      Product.findById(pack.productId).select('name sku category description disease ingredients suggestedDosage benefits size mrp').lean(),
      SystemSettings.findOne().select('firmName firmAddress manufacturingLicenseNo').lean(),
      Recall.findOne({ batchNo: pack.batchNo }).select('recallNo').lean()
    ]);
    const scannedAt = new Date();
    await SerializedPack.updateOne({ _id: pack._id, tokenHash }, { $inc: { scanCount: 1 }, $set: { lastScannedAt: scannedAt } }, { timestamps: false });
    let verificationStatus = 'NOT_RELEASED';
    let message = 'This pack does not currently have an active market-release approval.';
    if (pack.status === 'revoked' || pack.revokedAt || (batch.batchVerification && batch.batchVerification.revokedAt)) {
      verificationStatus = 'REVOKED';
      message = 'This pack or its parent batch verification has been revoked. Do not rely on this label.';
    } else if (recall) {
      verificationStatus = 'RECALLED';
      message = 'A recall record exists for this batch. Do not use; contact the manufacturer.';
    } else if (batch.expiryDate && new Date(batch.expiryDate) <= scannedAt) {
      verificationStatus = 'EXPIRED';
      message = 'The recorded expiry date has passed. Do not use this medicine.';
    } else if (batch.status === 'completed' && batch.qcStatus === 'approved' && batch.qcApprovedByUser &&
      batch.qcApprovedAt && batch.releasedBy && batch.releasedAt) {
      verificationStatus = 'VERIFIED';
      message = 'This individual pack is registered to a batch with independent QC approval and market release.';
    }
    const scanCount = Number(pack.scanCount || 0) + 1;
    const scanNotice = scanCount >= 20
      ? 'This QR has been scanned many times. Repeated scans can be legitimate; if unexpected, contact the manufacturer.'
      : null;
    res.set('Cache-Control', 'no-store');
    return res.json({
      verificationStatus, verified: verificationStatus === 'VERIFIED', message, scanNotice,
      pack: { serial: pack.serial, batchNo: pack.batchNo, scanCount },
      medicine: {
        name: product ? product.name || null : null, sku: product ? product.sku || null : null,
        category: product ? product.category || null : null, description: product ? product.description || null : null,
        indications: product ? product.disease || null : null, benefits: product ? product.benefits || null : null,
        suggestedDosage: product ? product.suggestedDosage || null : null, ingredients: product ? product.ingredients || null : null,
        packSize: product ? product.size || null : null, mrp: product && Number.isFinite(Number(product.mrp)) ? Number(product.mrp) : null
      },
      batch: { batchNo: batch.batchNo, manufacturingDate: batch.mfgDate || null, expiryDate: batch.expiryDate || null },
      manufacturer: {
        name: settings ? settings.firmName || null : null, address: settings ? settings.firmAddress || null : null,
        manufacturingLicenseNo: settings ? settings.manufacturingLicenseNo || null : null
      }
    });
  } catch (_) {
    return sendInternalError(_, req, res, { message: 'Pack verification is temporarily unavailable' });
  }
});
module.exports = router;
