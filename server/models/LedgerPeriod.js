const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

/**
 * One row per firm. Anything dated on or before lockedThrough cannot be posted, so a
 * closed month stays closed after the accountant has signed the returns.
 */
const ledgerPeriodSchema = new mongoose.Schema({
  lockedThrough: { type: Date, default: null },
  lockedAt: { type: Date, default: null },
  lockedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  note: { type: String, default: '', maxlength: 300 },
}, { timestamps: true });

ledgerPeriodSchema.plugin(tenantPlugin);

module.exports = mongoose.model('LedgerPeriod', ledgerPeriodSchema);
