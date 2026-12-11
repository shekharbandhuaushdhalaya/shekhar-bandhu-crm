const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const affectedCustomerSchema = new mongoose.Schema({
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer' },
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
  customerName: { type: String, required: true },
  invoiceNo: { type: String, required: true },
  invoiceDate: { type: Date },
  suppliedQty: { type: Number, required: true },
  notified: { type: Boolean, default: false },
  notifiedAt: { type: Date },
  notifiedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  notifiedByName: { type: String, default: '' },
  notificationMethod: { type: String, enum: ['email', 'phone', 'letter', 'portal', 'other', ''], default: '' },
  notificationReference: { type: String, default: '', trim: true },
  notificationNotes: { type: String, default: '', trim: true },
  recoveredQty: { type: Number, default: 0, min: 0 },
  recoveryAt: { type: Date, default: null },
  recoveredByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  recoveredByName: { type: String, default: '' },
  recoveryReference: { type: String, default: '', trim: true },
  recoveryNotes: { type: String, default: '', trim: true }
}, { _id: false });

const affectedDispatchSchema = new mongoose.Schema({
  challanId: { type: mongoose.Schema.Types.ObjectId, ref: 'Challan', required: true },
  challanNo: { type: String, required: true, trim: true },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
  customerName: { type: String, required: true, trim: true },
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
  invoiceNo: { type: String, default: '', trim: true },
  dispatchDate: { type: Date, default: null },
  suppliedQty: { type: Number, required: true, min: 0 },
  notified: { type: Boolean, default: false },
  notifiedAt: { type: Date, default: null },
  notifiedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  notifiedByName: { type: String, default: '' },
  notificationMethod: { type: String, enum: ['email', 'phone', 'letter', 'portal', 'other', ''], default: '' },
  notificationReference: { type: String, default: '', trim: true },
  notificationNotes: { type: String, default: '', trim: true },
  recoveredQty: { type: Number, default: 0, min: 0 }
}, { _id: false });

const recallSchema = new mongoose.Schema({
  recallNo: { type: String, required: true, trim: true },
  batchNo: { type: String, required: true, trim: true },
  batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'BatchProduction', default: null },
  stockHoldApplied: { type: Boolean, default: false },
  heldStockEntryCount: { type: Number, default: 0, min: 0 },
  heldStockBoxes: { type: Number, default: 0, min: 0 },
  containmentAppliedAt: { type: Date, default: null },
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
  productName: { type: String, required: true, trim: true },
  reason: { type: String, required: true, trim: true },
  severity: { type: String, enum: ['class_I', 'class_II', 'class_III'], default: 'class_II' }, // Class I = Life Threatening, Class II = Temporary, Class III = Minor/Labeling
  affectedCustomers: [affectedCustomerSchema],
  affectedDispatches: { type: [affectedDispatchSchema], default: [] },
  totalAffectedQty: { type: Number, default: 0 },
  recalledQty: { type: Number, default: 0 },
  status: { type: String, enum: ['initiated', 'in_progress', 'completed', 'closed'], default: 'initiated' },
  initiatedBy: { type: String, default: 'System' },
  initiatedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  statusUpdatedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  statusUpdatedByName: { type: String, default: '' },
  statusUpdatedAt: { type: Date },
  closureNotes: { type: String, default: '' }
}, { timestamps: true });

recallSchema.index({ recallNo: 1, batchNo: 1 });

recallSchema.index({ recallNo: 1 }, { unique: true });
recallSchema.plugin(tenantPlugin);
module.exports = mongoose.model('Recall', recallSchema);
