const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

/**
 * One row per request to erase a person, from the moment it arrives to the moment it is carried
 * out. The script (`scripts/erase-personal-data.js`) erases one record from a terminal; this is
 * the same operation with a requester, a second person's approval and a deadline attached, because
 * a statutory request that nobody recorded is a request the firm cannot prove it honoured.
 */
const erasureRequestSchema = new mongoose.Schema({
  partyType: { type: String, enum: ['customer', 'vendor', 'doctor', 'medicalRepresentative', 'contact', 'lead'], required: true },
  partyId: { type: mongoose.Schema.Types.ObjectId, required: true },
  // The name as it read when the request arrived. The erasure clears the record, so this is the
  // only place left that can say who the request was about.
  partyLabel: { type: String, default: '', trim: true, maxlength: 120 },
  requestedVia: { type: String, enum: ['portal', 'counter', 'phone'], default: 'portal' },
  requestedByName: { type: String, default: '', trim: true, maxlength: 120 },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reason: { type: String, default: '', trim: true, maxlength: 500 },

  status: { type: String, enum: ['pending', 'approved', 'rejected', 'executed'], default: 'pending' },
  requestedAt: { type: Date, default: Date.now },
  // Thirty days, stated on the row rather than computed at read time, so a reader sees the date
  // the firm promised even after the rule that produced it changes.
  dueAt: { type: Date, required: true },

  decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  decidedAt: { type: Date, default: null },
  decisionNote: { type: String, default: '', trim: true, maxlength: 500 },

  executedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  executedAt: { type: Date, default: null },
  result: { type: mongoose.Schema.Types.Mixed, default: null },
}, { timestamps: true });

erasureRequestSchema.index({ status: 1, dueAt: 1 });
erasureRequestSchema.index({ partyType: 1, partyId: 1, requestedAt: -1 });

erasureRequestSchema.plugin(tenantPlugin);

module.exports = mongoose.model('ErasureRequest', erasureRequestSchema);
