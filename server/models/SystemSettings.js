const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const systemSettingsSchema = new mongoose.Schema({
  key: { type: String, default: 'company_config' },
  firmName: { type: String, default: '' },
  firmAddress: { type: String, default: '' },
  firmEmail: { type: String, default: '' },
  firmPhone: { type: String, default: '' },
  firmGstin: { type: String, default: '' },
  bankName: { type: String, default: '' },
  bankAccountNo: { type: String, default: '' },
  bankIfsc: { type: String, default: '' },
  bankBranch: { type: String, default: '' },
  bankUpi: { type: String, default: '' },
  invoicePrefix: { type: String, default: 'INV' },
  quotationPrefix: { type: String, default: 'QT' },
  challanPrefix: { type: String, default: 'CH' },
  dispatchPrefix: { type: String, default: 'DP' },
  defaultTerms: {
    type: String,
    default: ''
  },
  defaultGstRate: { type: Number, default: 18 },
  signatureBase64: { type: String, default: '' },
  signatureUrl: { type: String, default: '' },
  dscSignatoryName: { type: String, default: '' },
  dscCertificateName: { type: String, default: '' },
  paymentGatewayEnabled: { type: Boolean, default: false },
  // TDS and TCS are opt-in: a firm that neither deducts nor collects them should not see
  // either appear on an invoice total by itself. Absent or false means off.
  tdsTcsEnabled: { type: Boolean, default: false },
  // 194Q applies only to a buyer above ₹10 crore turnover in the preceding year, so the
  // firm has to record that figure; null means nobody has, which is not the same as being
  // under the floor and must not be read as one.
  previousYearTurnover: { type: Number, default: null },
  razorpayKeyId: { type: String, default: '' },
  manufacturingLicenseNo: { type: String, default: '', trim: true },
  gmpCertificateNo: { type: String, default: '', trim: true },
  licenseValidTill: { type: Date, default: null },
  gmpValidTill: { type: Date, default: null },
  licenceValidityType: { type: String, enum: ['perpetual', 'time_bound', 'unknown'], default: 'unknown' },
  stateUtCode: { type: String, default: '', trim: true },
  licenceSerial: { type: String, default: '', trim: true },
  spcReissueDeadline: { type: Date, default: new Date('2028-07-24') },
  qrImageBase64: { type: String, default: '' },
  qrImageUrl: { type: String, default: '' },
  tradeDiscountMatrix: { type: mongoose.Schema.Types.Mixed, default: {} },
  salesPolicy: {
    autoApproveBelow: { type: Number, default: 50000 },
    maxAutoDiscountPercent: { type: Number, default: 10 },
    blockCreditLimit: { type: Boolean, default: true },
    // Days past due after which a dispatch is held. 0 keeps the check off.
    blockOverdueDays: { type: Number, default: 0, min: 0, max: 365 },
    allowBackorder: { type: Boolean, default: true }
  }
}, { timestamps: true });

systemSettingsSchema.index({ key: 1 }, { unique: true });
systemSettingsSchema.plugin(tenantPlugin);
module.exports = mongoose.model('SystemSettings', systemSettingsSchema);