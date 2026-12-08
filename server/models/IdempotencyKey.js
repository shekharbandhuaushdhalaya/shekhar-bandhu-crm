const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');
const schema = new mongoose.Schema({
  firmId: { type: mongoose.Schema.Types.ObjectId, ref: 'Firm', index: true, default: null },
  key: { type: String, required: true }, method: { type: String, required: true }, path: { type: String, required: true }, fingerprint: { type: String, required: true },
  status: { type: String, enum: ['processing','completed','needs_review','resolved_committed','resolved_not_committed'], default: 'processing' }, processingStartedAt: { type: Date, default: Date.now }, needsReviewAt: { type: Date, default: null }, resolvedAt: { type: Date, default: null }, resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, resolvedByName: { type: String, trim: true, maxlength: 150, default: '' }, resolvedOutcome: { type: String, enum: ['committed','not_committed'], default: null }, resolutionReason: { type: String, trim: true, maxlength: 1000, default: '' }, resolutionReference: { type: String, trim: true, maxlength: 200, default: '' }, statusCode: { type: Number, default: 200 }, response: { type: mongoose.Schema.Types.Mixed, default: null }, completedAt: { type: Date, default: null }
}, { timestamps: true });
schema.index({ firmId: 1, key: 1, method: 1, path: 1 }, { unique: true, name: 'firmId_1_key_1_method_1_path_1_unique' });
schema.index({ completedAt: 1 }, { expireAfterSeconds: 86400, name: 'completedAt_1_ttl' });
schema.index({ firmId: 1, status: 1, needsReviewAt: 1, createdAt: 1 }, { name: 'firmId_1_status_1_needsReviewAt_1_createdAt_1' });
schema.plugin(tenantPlugin);
module.exports = mongoose.model('IdempotencyKey', schema);
