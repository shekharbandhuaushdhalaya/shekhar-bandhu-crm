const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const mrSampleIssuanceSchema = new mongoose.Schema({
  mrId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'MedicalRepresentative',
    required: true,
    index: true,
  },
  visitId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'MrVisit',
    default: null,
    index: true
  },
  doctorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Doctor',
    required: true,
    index: true,
  },
  productId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true,
  },
  qty: {
    type: Number,
    required: true,
    min: 1,
  },
  unitCost: {
    type: Number,
    default: 0,
    min: 0
  },
  costStatus: { type: String, enum: ['verified', 'missing'], default: 'missing' },
  // Preserve the exact source-batch split when a handover consumes more than one lot.
  batchAllocations: [{
    batchNo: { type: String, default: '' },
    sourceInventoryEntryId: { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryEntry', default: null },
    warehouseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse', default: null },
    expiryDate: { type: Date, default: null },
    qty: { type: Number, required: true, min: 1 },
    unitCostPerBox: { type: Number, default: 0, min: 0 },
    costStatus: { type: String, enum: ['verified', 'missing'], default: 'missing' }
  }],
  date: {
    type: Date,
    default: Date.now,
  },
}, { timestamps: true });

mrSampleIssuanceSchema.index({ mrId: 1, doctorId: 1, date: -1 });

mrSampleIssuanceSchema.plugin(tenantPlugin);
module.exports = mongoose.model('MrSampleIssuance', mrSampleIssuanceSchema);
