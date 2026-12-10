const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

// One record per (product + vendor + warehouse + packing) — qty stored in BOXES
const inventoryEntrySchema = new mongoose.Schema({
  warehouseId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse', required: true },
  warehouseName: { type: String, required: true, trim: true },
  productId:     { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  productType:   { type: String, default: '', trim: true },
  size:          { type: String, default: '', trim: true },
  colour:        { type: String, default: '', trim: true },
  shape:         { type: String, default: '', trim: true },
  weight:        { type: String, default: '', trim: true },
  hsnCode:       { type: String, default: '', trim: true },
  vendorId:      { type: String, default: '', trim: true },
  vendorName:    { type: String, default: '', trim: true },
  qtyBoxes:      { type: Number, default: 0 },  // quantity in BOXES
  packing:       { type: Number, required: true, default: 0 }, // pcs/box
  batchNo:       { type: String, default: '', trim: true },
  mfgDate:       { type: Date },
  expiryDate:    { type: Date },
  purchaseRate:  { type: Number, default: 0 },
  // Purchase rate is not used for sample COGS until its explicit unit basis is recorded.
  purchaseRateBasis: { type: String, enum: ['unknown', 'per_box', 'per_piece'], default: 'unknown' },
  manufacturingUnitId:   { type: mongoose.Schema.Types.ObjectId, ref: 'ManufacturingUnit' },
  manufacturingUnitName: { type: String, default: '', trim: true },
  productionBatchId: { type: mongoose.Schema.Types.ObjectId, ref: 'BatchProduction', default: null },
  // For returned stock, retain the exact source stock entry rather than relying on a batch label alone.
  sourceInventoryEntryId: { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryEntry', default: null },
  marketReleased: { type: Boolean, default: true },
  marketReleasedAt: { type: Date, default: null },
  marketReleasedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  qcStatus: { type: String, enum: ['under_test', 'approved', 'rejected'], default: 'under_test' }
}, { timestamps: true });

// Unique stock slot = product + vendor + warehouse + packing size + batch + QC disposition.
// Approved and rejected stock must never collide in the same logical slot.
inventoryEntrySchema.index({ warehouseId: 1, productId: 1, vendorId: 1, packing: 1, batchNo: 1, qcStatus: 1 }, { unique: true });
inventoryEntrySchema.index({ warehouseId: 1, productId: 1, vendorId: 1, packing: 1, createdAt: 1 });
inventoryEntrySchema.index({ expiryDate: 1, qtyBoxes: 1 });

inventoryEntrySchema.plugin(tenantPlugin);
module.exports = mongoose.model('InventoryEntry', inventoryEntrySchema);
