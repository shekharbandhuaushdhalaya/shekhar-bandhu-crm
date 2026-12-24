const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

/**
 * One marketing payment against a campaign.
 *
 * The campaign used to carry a `spent` number that anyone could edit: no date, no vendor,
 * no journal entry, so the same rupee existed on the campaign card and nowhere in the books.
 * Each line here is evidence of a payment, and the campaign's `spent` is rebuilt from these.
 */
const schema = new mongoose.Schema({
  campaignId: { type: mongoose.Schema.Types.ObjectId, ref: 'Campaign', required: true },
  amount: { type: Number, required: true, min: 0 },
  date: { type: Date, default: Date.now },
  vendorName: { type: String, default: '', trim: true },
  paymentMode: { type: String, enum: ['cash', 'bank_transfer', 'upi', 'cheque'], default: 'bank_transfer' },
  reference: { type: String, default: '', trim: true },
  notes: { type: String, default: '', trim: true, maxlength: 1000 },
  journalEntryId: { type: mongoose.Schema.Types.ObjectId, ref: 'JournalEntry', default: null },
  ledgerStatus: { type: String, enum: ['posted', 'reversed'], default: 'posted' },
  reversedAt: { type: Date, default: null },
  reversedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reversalReason: { type: String, default: '', trim: true },
  createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdByName: { type: String, default: '' },
}, { timestamps: true });

schema.index({ firmId: 1, campaignId: 1, date: -1 });
schema.plugin(tenantPlugin);

module.exports = mongoose.model('CampaignSpend', schema);
