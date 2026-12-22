const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const vendorSchema = new mongoose.Schema({
  name: { type: String, default: '', trim: true },
  company: { type: String, default: '', trim: true },
  email: { type: String, default: '', trim: true, lowercase: true },
  phone: { type: String, default: '' },
  productCategory: { type: String, default: 'General' },
  regularBalance: { type: Number, default: 0 },
  cashBalance: { type: Number, default: 0 },
  paymentTerms: { type: String, default: 'Net 30' },
  gstin: { type: String, default: '', trim: true },
  state: { type: String, default: 'Maharashtra', trim: true },
  registeredName: { type: String, default: '', trim: true },
  displayName: { type: String, default: '', trim: true },
  contactPerson: { type: String, default: '', trim: true },
  addressPin: { type: String, default: '', trim: true },
  addressCity: { type: String, default: '', trim: true },
  pan: { type: String, default: '', trim: true },
  bankAccountNumber: { type: String, default: '', trim: true },
  bankIfsc: { type: String, default: '', trim: true },
  bankName: { type: String, default: '', trim: true },
  bankBranch: { type: String, default: '', trim: true },
  // Which TDS section this vendor's payments fall under, if any. Empty means the firm
  // does not deduct on this vendor, which is the right default: a wrong section withholds
  // money that then has to be refunded.
  tdsSection: { type: String, enum: ['', '194C', '194J', '194J_TECH', '194Q'], default: '' },
  // 194C pays 1% to an individual or HUF and 2% to everybody else.
  deducteeType: { type: String, enum: ['company', 'non_company'], default: 'company' },
  recordTracking: { type: String, enum: ['invoice_ledger', 'cash_ledger'], default: 'invoice_ledger' },
  manufacturingLicenseNo: { type: String, default: '', trim: true },
  manufacturingLicenseExpiry: { type: Date, default: null }
}, { timestamps: true });

vendorSchema.index({ name: 'text', company: 'text', email: 'text', productCategory: 'text' });
vendorSchema.index({ createdAt: -1 });

vendorSchema.plugin(tenantPlugin);
module.exports = mongoose.model('Vendor', vendorSchema);
