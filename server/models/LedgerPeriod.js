const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

/**
 * One row per firm. Anything dated on or before lockedThrough cannot be posted, so a
 * closed month stays closed after the accountant has signed the returns.
 */
const closeSchema = new mongoose.Schema({
  label: { type: String, required: true, maxlength: 40 },
  through: { type: Date, required: true },
  closedAt: { type: Date, default: Date.now },
  closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  entryId: { type: mongoose.Schema.Types.ObjectId, ref: 'JournalEntry', default: null },
  netProfitMinor: { type: Number, default: 0 },
  previousLockedThrough: { type: Date, default: null },
  reopenedAt: { type: Date, default: null },
  reopenedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reopenReason: { type: String, default: '', maxlength: 500 },
}, { _id: false });

const ledgerPeriodSchema = new mongoose.Schema({
  // Declared here so the plugin does not add a second, non-unique index on the same key.
  firmId: { type: mongoose.Schema.Types.ObjectId, ref: 'Firm', default: null },
  lockedThrough: { type: Date, default: null },
  lockedAt: { type: Date, default: null },
  lockedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  note: { type: String, default: '', maxlength: 300 },
  // Every fiscal-year close that has been posted, so a reopen can put the lock back
  // where it was instead of guessing.
  closes: { type: [closeSchema], default: [] },
}, { timestamps: true });

// One row per firm: two concurrent closes must not each create a lock that the other
// never sees.
ledgerPeriodSchema.index({ firmId: 1 }, { unique: true });

ledgerPeriodSchema.plugin(tenantPlugin);

module.exports = mongoose.model('LedgerPeriod', ledgerPeriodSchema);
