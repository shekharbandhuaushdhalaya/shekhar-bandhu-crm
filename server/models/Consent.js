const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

/**
 * One record per person per channel, not one per message. A doctor who said yes to
 * WhatsApp marketing and no to SMS has two rows, and the gate reads the row for the
 * channel it is about to use.
 *
 * `marketingStatus` starts at `unknown`, not `granted`: a record that was never asked is
 * not a record that agreed. `serviceStatus` starts at `allowed` because messages about a
 * visit that already happened, or samples already handed over, do not need marketing
 * consent — but a person can still withdraw from them, which is why it is a field.
 */
const consentSchema = new mongoose.Schema({
  partyType: { type: String, enum: ['Doctor', 'Customer'], required: true },
  partyId: { type: mongoose.Schema.Types.ObjectId, required: true },
  channel: { type: String, enum: ['whatsapp', 'sms', 'email'], required: true },

  marketingStatus: { type: String, enum: ['unknown', 'granted', 'withdrawn'], default: 'unknown' },
  serviceStatus: { type: String, enum: ['allowed', 'withdrawn'], default: 'allowed' },

  // The exact words the person agreed to. Without this a consent record cannot be shown
  // to a regulator or defended to the person who says they never agreed.
  wordingVersion: { type: String, default: '', trim: true, maxlength: 60 },
  source: { type: String, enum: ['verbal', 'form', 'app', 'import', 'phone_call'], default: 'verbal' },

  capturedAt: { type: Date, default: null },
  withdrawnAt: { type: Date, default: null },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  notes: { type: String, default: '', trim: true, maxlength: 1000 },
}, { timestamps: true, optimisticConcurrency: true });

consentSchema.index({ partyType: 1, partyId: 1, channel: 1 }, { unique: true });
consentSchema.index({ partyType: 1, partyId: 1 });

consentSchema.plugin(tenantPlugin);
module.exports = mongoose.model('Consent', consentSchema);
