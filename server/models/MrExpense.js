const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const mrExpenseSchema = new mongoose.Schema({
  mrId:          { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRepresentative', required: true },
  date:          { type: Date, required: true },
  category:      { type: String, enum: ['travel', 'food', 'stay', 'conveyance', 'stationery', 'mobile', 'misc'], required: true },
  amount:        { type: Number, required: true, min: 0 },
  description:   { type: String, default: '' },
  receiptUrl:    { type: String, default: '' }, // uploaded receipt image
  latitude:      { type: Number },
  longitude:     { type: Number },
  location:      { type: String, default: '' },
  status:        { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled', 'reversed'], default: 'pending' },
  createdBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdByName: { type: String, default: '' },
  cancelledBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  cancelledAt:   { type: Date, default: null },
  cancellationReason: { type: String, default: '' },
  approvedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  approvedAt:    { type: Date },
  rejectionReason:{ type: String, default: '' },
  reversedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reversedAt:    { type: Date, default: null },
  reversalReason: { type: String, default: '', trim: true, maxlength: 1000 },
  reversalReference: { type: String, default: '', trim: true, maxlength: 120 },
}, { timestamps: true });

mrExpenseSchema.index({ mrId: 1, date: -1 });
mrExpenseSchema.index({ status: 1 });

mrExpenseSchema.plugin(tenantPlugin);
module.exports = mongoose.model('MrExpense', mrExpenseSchema);
