const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const mrSampleBagSchema = new mongoose.Schema({
  mrId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'MedicalRepresentative',
    required: true,
  },
  productId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true,
  },
  batchNo: { type: String, default: '', trim: true },
  expiryDate: { type: Date, default: null },
  // Exact stock-lot contributions currently held in this field bag.
  sourceAllocations: [{
    sourceInventoryEntryId: { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryEntry', required: true },
    warehouseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse', required: true },
    batchNo: { type: String, required: true, trim: true },
    qty: { type: Number, required: true, min: 1, validate: Number.isInteger },
    packing: { type: Number, required: true, min: 1 },
    expiryDate: { type: Date, required: true },
    mfgDate: { type: Date, default: null },
    productionBatchId: { type: mongoose.Schema.Types.ObjectId, ref: 'BatchProduction', default: null },
    manufacturingUnitId: { type: mongoose.Schema.Types.ObjectId, ref: 'ManufacturingUnit', default: null },
    manufacturingUnitName: { type: String, default: '' },
    marketReleased: { type: Boolean, default: false },
    purchaseRate: { type: Number, default: 0, min: 0 },
    purchaseRateBasis: { type: String, enum: ['unknown', 'per_box', 'per_piece'], default: 'unknown' },
    unitCostPerBox: { type: Number, default: 0, min: 0 },
    costStatus: { type: String, enum: ['verified', 'missing'], default: 'missing' }
  }],
  qty: { type: Number, required: true, default: 0, min: 0 },
  unitCostPerBox: { type: Number, default: 0, min: 0 },
  costStatus: { type: String, enum: ['verified', 'missing'], default: 'missing' },
  allocatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  allocatedAt: { type: Date, default: Date.now },
}, { timestamps: true });

mrSampleBagSchema.index({ mrId: 1, productId: 1, batchNo: 1 }, { unique: true });

mrSampleBagSchema.plugin(tenantPlugin);
module.exports = mongoose.model('MrSampleBag', mrSampleBagSchema);
