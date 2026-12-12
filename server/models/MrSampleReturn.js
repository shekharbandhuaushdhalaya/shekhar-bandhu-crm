const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const mrSampleReturnSchema = new mongoose.Schema({
  returnNo: { type: String, required: true, trim: true },
  mrId: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRepresentative', required: true, index: true },
  returnedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  returnedByName: { type: String, required: true, trim: true },
  returnedAt: { type: Date, required: true, default: Date.now },
  reason: { type: String, required: true, trim: true, minlength: 10, maxlength: 1000 },
  // Every returned unit is held outside saleable warehouse stock until an
  // authorised quality disposition workflow accepts or rejects it.
  status: { type: String, enum: ['quarantined', 'disposed'], default: 'quarantined' },
  disposition: {
    outcome: { type: String, enum: ['destroyed', 'returned_to_warehouse'] },
    method: { type: String, enum: ['incineration', 'authorized_waste_contractor', 'other', 'independent_qc_reinspection'] },
    reason: { type: String, trim: true, minlength: 10, maxlength: 1000 },
    evidenceRef: { type: String, trim: true, maxlength: 500 },
    disposedAt: { type: Date },
    disposedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    disposedByName: { type: String, trim: true, maxlength: 150 },
    witnessedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    witnessedByName: { type: String, trim: true, maxlength: 150 }
  },
  items: [{
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    batchNo: { type: String, required: true, trim: true },
    qty: { type: Number, required: true, min: 1, validate: Number.isInteger },
    unitCostPerBox: { type: Number, default: 0, min: 0 },
    costStatus: { type: String, enum: ['verified', 'missing'], default: 'missing' },
    expiryDate: { type: Date, default: null },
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
      unitCostPerBox: { type: Number, default: 0, min: 0 },
      costStatus: { type: String, enum: ['verified', 'missing'], default: 'missing' }
    }],
    condition: { type: String, enum: ['sealed', 'damaged', 'expired', 'recalled', 'other'], required: true },
    notes: { type: String, default: '', trim: true, maxlength: 500 }
  }]
}, { timestamps: true });

mrSampleReturnSchema.index({ mrId: 1, returnedAt: -1 });
mrSampleReturnSchema.index({ returnNo: 1 }, { unique: true });
mrSampleReturnSchema.plugin(tenantPlugin);
module.exports = mongoose.model('MrSampleReturn', mrSampleReturnSchema);
