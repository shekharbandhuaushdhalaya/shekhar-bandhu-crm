const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

// The line is a snapshot: the invoice as it stood when the run was built. If somebody
// pays part of it by another route afterwards, posting refuses rather than paying twice,
// and the advice still shows what the approver actually saw.
const paymentRunLineSchema = new mongoose.Schema({
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true },
  invoiceNo: { type: String, default: '', trim: true },
  vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', default: null },
  vendorName: { type: String, default: '', trim: true },
  invoiceDate: { type: Date, default: null },
  dueDate: { type: Date, default: null },
  amount: { type: Number, required: true, min: 0 },
  overdueDays: { type: Number, default: 0, min: 0 },
}, { _id: false });

const paymentRunSchema = new mongoose.Schema({
  runNo: { type: String, required: true, trim: true },
  asOfDate: { type: Date, required: true },
  dueOnOrBefore: { type: Date, required: true },
  mode: { type: String, enum: ['regular', 'cash'], default: 'regular' },
  status: { type: String, enum: ['draft', 'approved', 'posted', 'cancelled'], default: 'draft' },
  lines: [paymentRunLineSchema],
  totals: {
    amount: { type: Number, default: 0 },
    invoices: { type: Number, default: 0 },
    vendors: { type: Number, default: 0 },
    // Withheld at posting; `amount` stays the gross the invoices came to, so the cash that
    // left the bank is `amount - tds`.
    tds: { type: Number, default: 0 },
  },
  notes: { type: String, default: '', trim: true },
  createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdByName: { type: String, default: '', trim: true },
  approvedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  approvedByName: { type: String, default: '', trim: true },
  approvedAt: { type: Date, default: null },
  postedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  postedByName: { type: String, default: '', trim: true },
  postedAt: { type: Date, default: null },
  paymentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Payment' }],
  cancelledReason: { type: String, default: '', trim: true },
  cancelledByName: { type: String, default: '', trim: true },
}, { timestamps: true });

paymentRunSchema.index({ runNo: 1 }, { unique: true });
paymentRunSchema.index({ status: 1, createdAt: -1 });

paymentRunSchema.plugin(tenantPlugin);

module.exports = mongoose.model('PaymentRun', paymentRunSchema);
