const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const stockTransferSchema = new mongoose.Schema({
  transferNo:        { type: String, unique: true },
  fromWarehouseId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse', required: true },
  fromWarehouseName: { type: String, default: '' },
  toWarehouseId:     { type: mongoose.Schema.Types.ObjectId, ref: 'Warehouse', required: true },
  toWarehouseName:   { type: String, default: '' },
  items: [{
    productId:       { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    productName:     { type: String, default: '' },
    qtyBoxes:        { type: Number, required: true },
    packing:         { type: Number, default: 1 },
    batchNo:         { type: String, default: '' }
  }],
  status:            { type: String, enum: ['pending', 'shipping', 'in_transit', 'cancelling', 'completed', 'cancelled'], default: 'pending' },
  notes:             { type: String, default: '' },
  createdBy:         { type: String, default: '' },
  approvedBy:         { type: String, default: '' },
  approvedAt:         { type: Date, default: null },
  challanId:          { type: mongoose.Schema.Types.ObjectId, ref: 'Challan', default: null },
  challanNo:          { type: String, default: '' },
  shippedAt:          { type: Date, default: null },
  receivedAt:         { type: Date, default: null },
  cancelledAt:        { type: Date, default: null },
}, { timestamps: true });

stockTransferSchema.index({ transferNo: 1 });
stockTransferSchema.index({ createdAt: -1 });
stockTransferSchema.index({ firmId: 1, challanId: 1 }, { sparse: true });

stockTransferSchema.plugin(tenantPlugin);
module.exports = mongoose.model('StockTransfer', stockTransferSchema);
