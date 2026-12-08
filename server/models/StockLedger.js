const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

// Stock ledger — every IN/OUT movement for a product
const stockLedgerSchema = new mongoose.Schema({
  productId:     { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  warehouseId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse', required: true },
  warehouseName: { type: String, required: true, trim: true },
  type:          { type: String, enum: ['IN', 'OUT', 'ADJUSTMENT'], required: true },
  qtyBoxes:      { type: Number, required: true },          // positive for IN, negative for OUT
  balanceBoxes:  { type: Number, required: true },          // running balance after this entry
  reference:     { type: String, default: '', trim: true }, // e.g. invoice no, challan no
  note:          { type: String, default: '', trim: true },
  createdBy:     { type: String, default: '', trim: true },
  packing:       { type: Number, default: 0 },              // packing size (pcs/box)
  vendorId:      { type: String, default: '', trim: true },
  vendorName:    { type: String, default: '', trim: true },
  batchNo:       { type: String, default: '', trim: true },
  unitCostPerBox: { type: Number, default: undefined, min: 0 },
  costStatus:     { type: String, enum: ['verified', 'missing'], default: undefined },
  mfgDate:       { type: Date },
  expiryDate:    { type: Date },
  manufacturingUnitId:   { type: mongoose.Schema.Types.ObjectId, ref: 'ManufacturingUnit' },
  manufacturingUnitName: { type: String, default: '', trim: true },
  // Idempotency key for a single authoritative physical stock movement.
  movementKey: { type: String, default: undefined, trim: true }
}, { timestamps: true });

stockLedgerSchema.index({ productId: 1, createdAt: -1 });
stockLedgerSchema.index({ movementKey: 1 }, { unique: true, sparse: true });

stockLedgerSchema.plugin(tenantPlugin);
module.exports = mongoose.model('StockLedger', stockLedgerSchema);
