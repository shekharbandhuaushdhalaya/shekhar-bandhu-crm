const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const notificationSchema = new mongoose.Schema({
  title:     { type: String, required: true, trim: true },
  message:   { type: String, required: true, trim: true },
  type:      { type: String, enum: ['info', 'alert', 'compliance', 'system'], default: 'info' },
  isRead:    { type: Boolean, default: false },
  userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, // Null represents a global broadcast
  readBy:    [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], // per-user read state for global broadcasts
  link:      { type: String, default: '' },
  // Stable event key prevents duplicate reminders when multiple workers overlap or retry.
  dedupeKey: { type: String, default: null, trim: true, maxlength: 180 },
}, { timestamps: true });

notificationSchema.index({ userId: 1, isRead: 1 });
notificationSchema.index({ createdAt: -1 });
notificationSchema.index(
  { firmId: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } }
);

notificationSchema.plugin(tenantPlugin);
module.exports = mongoose.model('Notification', notificationSchema);
