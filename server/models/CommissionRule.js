const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');
const slabSchema = new mongoose.Schema({ min: Number, max: Number, percent: Number }, { _id: false });
const schema = new mongoose.Schema({
  name: { type: String, required: true },
  active: { type: Boolean, default: false },
  approvalStatus: { type: String, enum: ['draft', 'pending_approval', 'approved', 'rejected', 'superseded'], default: 'draft', index: true },
  createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdByName: { type: String, default: '' },
  submittedAt: { type: Date, default: null },
  approvedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  approvedByName: { type: String, default: '' },
  approvedAt: { type: Date, default: null },
  rejectedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  rejectedByName: { type: String, default: '' },
  rejectedAt: { type: Date, default: null },
  rejectionReason: { type: String, default: '', trim: true },
  appliesTo: { type: String, enum: ['mr','salesperson','all'], default: 'all' },
  personId: { type: mongoose.Schema.Types.ObjectId, default: null },
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
  percent: { type: Number, default: 0 },
  slabs: [slabSchema],
  basis: { type: String, enum: ['net_sales','collections'], default: 'net_sales' },
  validFrom: { type: Date, default: Date.now },
  validUntil: { type: Date, default: null }
}, { timestamps: true });
schema.index({ firmId: 1, approvalStatus: 1, validFrom: 1, validUntil: 1 });
schema.index({ firmId: 1, active: 1, appliesTo: 1, personId: 1, productId: 1, customerId: 1 });
schema.plugin(tenantPlugin);
module.exports = mongoose.model('CommissionRule', schema);
