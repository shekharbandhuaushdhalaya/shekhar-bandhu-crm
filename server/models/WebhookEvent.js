const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');
const webhookEventSchema = new mongoose.Schema({
  provider: { type: String, required: true },
  eventId: { type: String, required: true },
  eventType: { type: String, default: '' },
  signatureValid: { type: Boolean, default: false },
  payload: { type: mongoose.Schema.Types.Mixed, default: {} },
  status: { type: String, enum: ['received','processing','processed','failed','ignored'], default: 'received' },
  processingStartedAt: { type: Date, default: null },
  processingToken: { type: String, default: '' },
  attempts: { type: Number, default: 0 },
  lastError: { type: String, default: '' },
  processedAt: { type: Date, default: null }
}, { timestamps: true });
webhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });
webhookEventSchema.index({ status: 1, createdAt: -1 });
webhookEventSchema.plugin(tenantPlugin);
module.exports = mongoose.model('WebhookEvent', webhookEventSchema);
