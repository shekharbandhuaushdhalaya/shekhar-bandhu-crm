const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');
const itemSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  name: { type: String, required: true },
  batchNo: { type: String, default: '' },
  sourceInventoryEntryId: { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryEntry', default: null },
  sourceLotLineageVerified: { type: Boolean, default: false },
  productionBatchId: { type: mongoose.Schema.Types.ObjectId, ref: 'BatchProduction', default: null },
  manufacturingUnitId: { type: mongoose.Schema.Types.ObjectId, ref: 'ManufacturingUnit', default: null },
  manufacturingUnitName: { type: String, default: '' },
  mfgDate: { type: Date, default: null },
  expiryDate: { type: Date, default: null },
  sourceMarketReleased: { type: Boolean, default: false },
  purchaseRate: { type: Number, default: 0, min: 0 },
  purchaseRateBasis: { type: String, enum: ['unknown', 'per_box', 'per_piece'], default: 'unknown' },
  qty: { type: Number, required: true, min: 0.0001 },
  billableQty: { type: Number, default: 0, min: 0 },
  freeQty: { type: Number, default: 0, min: 0 },
  packing: { type: Number, default: 1 },
  rate: { type: Number, default: 0 },
  gstRate: { type: Number, default: 0 },
  vendorId: { type: String, default: '', trim: true },
  vendorName: { type: String, default: '', trim: true },
  condition: { type: String, enum: ['saleable','damaged','expired','other'], default: 'saleable' },
  reason: { type: String, default: '' },
  qcDisposition: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  qcReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  qcReviewedByName: { type: String, default: '' },
  qcReviewedAt: { type: Date, default: null },
  qcReviewNotes: { type: String, default: '' }
}, { _id: false });
const schema = new mongoose.Schema({
  returnNo: { type: String, required: true },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
  customerName: { type: String, required: true },
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
  invoiceNo: { type: String, default: '' },
  challanId: { type: mongoose.Schema.Types.ObjectId, ref: 'Challan', default: null },
  challanNo: { type: String, default: '' },
  warehouseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse', required: true },
  status: { type: String, enum: ['draft','posted','reversed','cancelled'], default: 'draft' },
  resolution: { type: String, enum: ['credit_note','refund','replacement','none'], default: 'credit_note' },
  items: [itemSchema],
  totalAmount: { type: Number, default: 0 },
  postedAt: { type: Date, default: null },
  postedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  creditNoteId: { type: mongoose.Schema.Types.ObjectId, ref: 'CreditNote', default: null },
  reversedAt: { type: Date, default: null },
  reversedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  requestedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  requestedByName: { type: String, default: '' },
  reversalReason: { type: String, default: '' }
}, { timestamps: true });
schema.index({ firmId: 1, returnNo: 1 }, { unique: true });
schema.index({ firmId: 1, customerId: 1, createdAt: -1 });
schema.plugin(tenantPlugin);
module.exports = mongoose.model('SalesReturn', schema);
