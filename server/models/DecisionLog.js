const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

/**
 * Append-only. Nothing in the application updates or deletes a decision log row, which is
 * what lets an auditor reconstruct who knew what, and when, for a regulated release.
 */
const decisionLogSchema = new mongoose.Schema({
  decisionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Decision', required: true, index: true },
  action: {
    type: String,
    enum: ['created', 'auto_approved', 'step_approved', 'step_rejected', 'escalated', 'returned', 'cancelled', 'expired', 'executed'],
    required: true,
  },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  actorRole: { type: String, default: '' },
  note: { type: String, default: '', maxlength: 2000 },
  snapshot: { type: mongoose.Schema.Types.Mixed, default: {} },
  at: { type: Date, default: Date.now },
}, { timestamps: { createdAt: false, updatedAt: false } });

decisionLogSchema.index({ decisionId: 1, at: 1 });

decisionLogSchema.pre('updateOne', function rejectUpdate() {
  throw new Error('DecisionLog is append-only');
});
decisionLogSchema.pre('deleteOne', function rejectDelete() {
  throw new Error('DecisionLog is append-only');
});

decisionLogSchema.plugin(tenantPlugin);

module.exports = mongoose.model('DecisionLog', decisionLogSchema);
