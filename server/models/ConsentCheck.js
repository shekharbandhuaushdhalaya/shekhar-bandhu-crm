const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

/**
 * What the gate would have decided, when it was not allowed to act on the decision.
 *
 * In warn mode a refusal is recorded and the message still goes out; in block mode a
 * refusal is recorded and the message does not. This collection is how an owner reads the
 * cost of switching to block before switching: how many messages to how many people would
 * have been refused, by channel, purpose and source.
 *
 * It deliberately holds no message text and no phone number. A shadow report answers "how
 * many", and keeping the words would turn an observation into a second copy of the
 * marketing database with none of its retention rules. The party id is enough to count
 * distinct people.
 */
const consentCheckSchema = new mongoose.Schema({
  partyType: { type: String, enum: ['Doctor', 'Customer'], required: true },
  partyId: { type: mongoose.Schema.Types.ObjectId, required: true },
  channel: { type: String, enum: ['whatsapp', 'sms', 'email'], required: true },
  purpose: { type: String, enum: ['service', 'marketing'], required: true },

  // The code the gate would have returned: CONSENT_MISSING or CONSENT_WITHDRAWN.
  verdict: { type: String, required: true, maxlength: 40 },
  // Which mode produced this row: warn records a send that still happened, block a refusal.
  mode: { type: String, enum: ['warn', 'block'], required: true },
  // What asked: a campaign, the doctor greeting, the digest, a visit summary.
  source: { type: String, default: 'unknown', trim: true, maxlength: 40 },

  at: { type: Date, default: Date.now, required: true },
}, { timestamps: false, optimisticConcurrency: false });

consentCheckSchema.index({ at: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });
consentCheckSchema.index({ at: 1, channel: 1, purpose: 1, source: 1, verdict: 1 });
consentCheckSchema.index({ partyType: 1, partyId: 1, at: -1 });

consentCheckSchema.plugin(tenantPlugin);
module.exports = mongoose.model('ConsentCheck', consentCheckSchema);
