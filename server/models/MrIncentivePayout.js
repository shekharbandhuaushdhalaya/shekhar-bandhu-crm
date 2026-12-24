const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

/**
 * What a field representative earned for one month, and what happened to it.
 *
 * The incentive screens reported achievement only: with no payout record there was
 * nothing for the ledger to accrue and nothing for a payment to settle. This is that
 * record. One per representative per accounting month, so a re-run of the draft cannot
 * pay the same month twice.
 */
const schema = new mongoose.Schema({
  mrId: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRepresentative', required: true },
  periodYear: { type: Number, required: true },
  periodMonth: { type: Number, required: true, min: 1, max: 12 },
  policyId: { type: mongoose.Schema.Types.ObjectId, ref: 'CommissionRule', required: true },

  targetAmount: { type: Number, default: 0 },
  achievedAmount: { type: Number, default: 0 },
  achievementPercent: { type: Number, default: null },
  slabPercent: { type: Number, required: true },
  payoutAmount: { type: Number, required: true, min: 0 },

  status: { type: String, enum: ['draft', 'approved', 'paid', 'cancelled'], default: 'draft', index: true },

  createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdByName: { type: String, default: '' },
  approvedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  approvedByName: { type: String, default: '' },
  approvedAt: { type: Date, default: null },

  paidAt: { type: Date, default: null },
  paidByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  paymentReference: { type: String, default: '', trim: true },

  // A payout can be approved while posting is off; the reason is kept beside the flag
  // that produced it so a later reader does not have to guess why no journal exists.
  ledgerStatus: { type: String, enum: ['not_posted', 'posted'], default: 'not_posted' },
  ledgerNote: { type: String, default: '' },
  accrualJournalId: { type: mongoose.Schema.Types.ObjectId, ref: 'JournalEntry', default: null },
  paymentJournalId: { type: mongoose.Schema.Types.ObjectId, ref: 'JournalEntry', default: null },

  cancellationReason: { type: String, default: '', trim: true },
}, { timestamps: true });

schema.index({ firmId: 1, mrId: 1, periodYear: 1, periodMonth: 1 }, { unique: true });
schema.index({ firmId: 1, periodYear: 1, periodMonth: 1, status: 1 });
schema.plugin(tenantPlugin);

module.exports = mongoose.model('MrIncentivePayout', schema);
