const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const doctorGreetingDeliverySchema = new mongoose.Schema({
  doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true },
  eventType: { type: String, enum: ['Birthday', 'Anniversary'], required: true },
  eventYear: { type: Number, required: true, min: 2000 },
  status: { type: String, enum: ['sending', 'sent', 'failed', 'dead_letter'], default: 'sending', required: true },
  attempts: { type: Number, default: 0, min: 0 },
  leaseExpiresAt: { type: Date, default: null },
  lastAttemptAt: { type: Date, default: null },
  // Earliest time a failed delivery may be retried (exponential backoff).
  nextAttemptAt: { type: Date, default: null },
  deadLetteredAt: { type: Date, default: null },
  // Manual recovery trail; the full audit record is written to the audit log.
  requeueCount: { type: Number, default: 0, min: 0 },
  lastRequeuedAt: { type: Date, default: null },
  lastRequeuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  sentAt: { type: Date, default: null },
  channel: { type: String, default: null },
  lastError: { type: String, default: '', maxlength: 500 }
}, { timestamps: true });

doctorGreetingDeliverySchema.index(
  { doctorId: 1, eventType: 1, eventYear: 1 },
  { unique: true }
);
doctorGreetingDeliverySchema.index({ status: 1, leaseExpiresAt: 1 });
doctorGreetingDeliverySchema.index({ status: 1, nextAttemptAt: 1 });

doctorGreetingDeliverySchema.plugin(tenantPlugin);
module.exports = mongoose.model('DoctorGreetingDelivery', doctorGreetingDeliverySchema);
