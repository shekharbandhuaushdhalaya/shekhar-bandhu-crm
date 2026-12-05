const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');
const schema = new mongoose.Schema({
  batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'BatchProduction', required: true },
  inventoryEntryId: { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryEntry', required: true },
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  packIndex: { type: Number, required: true, min: 1 },
  serial: { type: String, required: true, trim: true },
  batchNo: { type: String, required: true, trim: true },
  tokenHash: { type: String, required: true, select: false },
  status: { type: String, enum: ['active', 'revoked'], default: 'active' },
  issuedAt: { type: Date, required: true, default: Date.now },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  scanCount: { type: Number, default: 0, min: 0 },
  lastScannedAt: { type: Date, default: null },
  revokedAt: { type: Date, default: null },
  revokedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  revocationReason: { type: String, default: '', maxlength: 500 }
}, { timestamps: true });
schema.index({ inventoryEntryId: 1, packIndex: 1 }, { unique: true });
schema.index({ tokenHash: 1 }, { unique: true });
schema.index({ batchId: 1, createdAt: 1, _id: 1 });
schema.plugin(tenantPlugin);
module.exports = mongoose.model('SerializedPack', schema);
