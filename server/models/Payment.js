const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const paymentAllocationSchema = new mongoose.Schema({
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true },
  invoiceNo: { type: String, default: '', trim: true },
  amountAllocated: { type: Number, min: 0 },
  amountApplied: { type: Number, min: 0 },
  allocatedAt: { type: Date, default: Date.now },
  allocatedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  allocatedByName: { type: String, default: '' }
}, { _id: false });

const paymentSchema = new mongoose.Schema({
  type: { 
    type: String, 
    enum: ['receive', 'make'], 
    required: true 
  },
  partyType: {
    type: String,
    enum: ['Customer', 'Vendor', 'Clearing'],
    required: true
  },
  partyId: {
    type: mongoose.Schema.Types.ObjectId,
    // A clearing settlement moves money between our own accounts, so there is
    // no party document to point at.
    required() { return this.partyType !== 'Clearing'; },
    refPath: 'partyType'
  },
  partyName: { 
    type: String, 
    required: true, 
    trim: true 
  },
  amount: { 
    type: Number, 
    required: true, 
    min: 0 
  },
  // A vendor payment can settle more than leaves the bank: TDS withheld goes to the vendor
  // and to TDS payable, not out in cash. `amount` stays the money that moved, `settledAmount`
  // is what the vendor was credited, so every cash figure downstream keeps reading `amount`.
  tdsAmount: { type: Number, default: 0, min: 0 },
  tdsSection: { type: String, default: '', trim: true },
  tdsRate: { type: Number, default: 0 },
  tdsPan: { type: String, default: '', trim: true, uppercase: true },
  settledAmount: {
    type: Number,
    default: function() { return Number(this.amount || 0) + Number(this.tdsAmount || 0); }
  },
  unallocatedAmount: {
    type: Number,
    default: function() { return this.amount || 0; }
  },
  mode: { 
    type: String, 
    enum: ['regular', 'cash'], 
    default: 'regular' 
  },
  paymentMethod: { 
    type: String, 
    enum: ['Cash', 'Bank Transfer', 'Cheque', 'UPI'], 
    default: 'Cash' 
  },
  referenceNo: { 
    type: String, 
    default: '', 
    trim: true 
  },
  gatewayTransactionId: { type: String, default: '', trim: true },
  gatewayMethod: { type: String, default: '', trim: true, maxlength: 40 },
  gatewayOrderId: { type: String, default: '', trim: true },
  notes: { 
    type: String, 
    default: '', 
    trim: true 
  },
  date: { 
    type: Date, 
    default: Date.now 
  },
  status: {
    type: String,
    enum: ['active', 'reversed'],
    default: 'active',
    index: true,
  },
  createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdByName: { type: String, default: '' },
  approvedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  approvedByName: { type: String, default: '' },
  approvedAt: { type: Date, default: null },
  reversedAt: { type: Date, default: null },
  reversedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reversedByName: { type: String, default: '' },
  reversalReason: { type: String, default: '', trim: true },
  allocations: [paymentAllocationSchema]
}, { timestamps: true });

paymentSchema.pre('save', function () {
  if (this.allocations && this.allocations.length > 0) {
    this.allocations.forEach(alloc => {
      if (alloc.amountApplied !== undefined && alloc.amountAllocated === undefined) {
        alloc.amountAllocated = alloc.amountApplied;
      } else if (alloc.amountAllocated !== undefined && alloc.amountApplied === undefined) {
        alloc.amountApplied = alloc.amountAllocated;
      }
    });
  }
});

// Index for easy searching
paymentSchema.index({ partyName: 'text', paymentMethod: 'text', referenceNo: 'text' });
paymentSchema.index({ date: -1, createdAt: -1 });
paymentSchema.index({ firmId: 1, gatewayTransactionId: 1 }, { unique: true, partialFilterExpression: { gatewayTransactionId: { $type: 'string', $ne: '' } } });

paymentSchema.plugin(tenantPlugin);
module.exports = mongoose.model('Payment', paymentSchema);
