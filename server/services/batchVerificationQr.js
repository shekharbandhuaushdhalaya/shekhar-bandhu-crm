const crypto = require('crypto');
const QRCode = require('qrcode');
const config = require('../src/config');
const BatchProduction = require('../models/BatchProduction');
const { getFirmId } = require('../utils/tenantContext');

function deriveBatchVerificationToken(input) {
  if (!input || !input.firmId || !input.batchId || !input.secret) throw new Error('Firm, batch and signing secret are required');
  return crypto.createHmac('sha256', input.secret)
    .update(String(input.firmId) + ':' + String(input.batchId) + ':batch-verification:v1')
    .digest('hex');
}
function hashBatchVerificationToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}
function isBatchEligibleForQr(batch, now) {
  const currentTime = now || new Date();
  // Generate the BMR label after independent QC signoff. The public verifier
  // remains NOT_RELEASED until the separate market-release approval is recorded.
  if (!batch || batch.status !== 'completed' || batch.qcStatus !== 'approved' ||
      !batch.qcApprovedByUser || !batch.qcApprovedAt) return false;
  if (batch.recallHold && batch.recallHold.active) return false;
  if (batch.batchVerification && batch.batchVerification.revokedAt) return false;
  if (batch.expiryDate && new Date(batch.expiryDate) <= currentTime) return false;
  return true;
}
async function createBatchVerificationQr(batch) {
  if (!isBatchEligibleForQr(batch) || !config.jwtSecret) return null;
  const firmId = getFirmId();
  if (!firmId) return null;
  const token = deriveBatchVerificationToken({ firmId: String(firmId), batchId: String(batch._id), secret: config.jwtSecret });
  const tokenHash = hashBatchVerificationToken(token);
  const current = await BatchProduction.findById(batch._id).select('+batchVerification.tokenHash').lean();
  if (!current || (current.batchVerification && current.batchVerification.revokedAt)) return null;
  const storedHash = current.batchVerification && current.batchVerification.tokenHash;
  if (storedHash && storedHash !== tokenHash) return null;
  if (!storedHash) {
    await BatchProduction.updateOne({
      _id: batch._id,
      $or: [
        { 'batchVerification.tokenHash': { $exists: false } },
        { 'batchVerification.tokenHash': null }
      ]
    }, { $set: { 'batchVerification.tokenHash': tokenHash, 'batchVerification.issuedAt': new Date() } }, { timestamps: false });
  }
  const persisted = await BatchProduction.findById(batch._id).select('+batchVerification.tokenHash').lean();
  if (!persisted || !persisted.batchVerification || persisted.batchVerification.tokenHash !== tokenHash || persisted.batchVerification.revokedAt) return null;
  const verifyUrl = new URL('/verify/batch/' + token, config.publicAppUrl).toString();
  const qrImageDataUrl = await QRCode.toDataURL(verifyUrl, { errorCorrectionLevel: 'M', margin: 2, width: 320 });
  const marketReleased = Boolean(batch.releasedBy && batch.releasedAt);
  return { status: marketReleased ? 'ACTIVE' : 'PENDING_RELEASE', batchNo: batch.batchNo, verifyUrl, qrImageDataUrl, issuedAt: persisted.batchVerification.issuedAt || new Date(),
    scanCount: Number(persisted.batchVerification.scanCount || 0),
    lastScannedAt: persisted.batchVerification.lastScannedAt || null };
}
module.exports = { deriveBatchVerificationToken, hashBatchVerificationToken, isBatchEligibleForQr, createBatchVerificationQr };
