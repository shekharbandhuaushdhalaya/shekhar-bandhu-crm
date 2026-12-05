const crypto = require('crypto');
const QRCode = require('qrcode');
const config = require('../src/config');

function derivePackVerificationToken({ firmId, batchId, packId, secret }) {
  if (!firmId || !batchId || !packId || !secret) throw new Error('Firm, batch, pack and signing secret are required');
  return crypto.createHmac('sha256', secret)
    .update(String(firmId) + ':' + String(batchId) + ':' + String(packId) + ':pack-verification:v1')
    .digest('hex');
}
function hashPackVerificationToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}
async function renderPackVerificationQr({ firmId, batchId, packId }) {
  if (!firmId || !batchId || !packId || !config.jwtSecret || !config.publicAppUrl) {
    throw new Error('Pack verification URL and signing configuration are required');
  }
  const token = derivePackVerificationToken({ firmId, batchId, packId, secret: config.jwtSecret });
  const verifyUrl = new URL('/verify/pack/' + token, config.publicAppUrl).toString();
  const qrImageDataUrl = await QRCode.toDataURL(verifyUrl, { errorCorrectionLevel: 'M', margin: 2, width: 280 });
  return { verifyUrl, qrImageDataUrl };
}
module.exports = { derivePackVerificationToken, hashPackVerificationToken, renderPackVerificationQr };
