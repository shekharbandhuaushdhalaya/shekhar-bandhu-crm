const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

/**
 * Chart of accounts. `code` is what journals reference, `systemKey` is how the posting
 * code finds an account without hard-coding a number that an accountant may renumber.
 */
const ledgerAccountSchema = new mongoose.Schema({
  code: { type: String, required: true, trim: true, uppercase: true },
  name: { type: String, required: true, trim: true },
  type: { type: String, enum: ['asset', 'liability', 'equity', 'income', 'expense'], required: true },
  // Absent for accounts the posting code never looks up by name.
  systemKey: { type: String, trim: true, lowercase: true },
  // A group only holds other accounts; nothing may be posted to it.
  isGroup: { type: Boolean, default: false },
  // Reports fold a child's balance into this account so a GST payable reads as one
  // line while the CGST/SGST/IGST split stays available for returns.
  parentCode: { type: String, trim: true, uppercase: true, default: '' },
  isActive: { type: Boolean, default: true },
  description: { type: String, default: '', maxlength: 300 },
}, { timestamps: true });

ledgerAccountSchema.index({ code: 1 }, { unique: true });
ledgerAccountSchema.index({ systemKey: 1 }, { unique: true, partialFilterExpression: { systemKey: { $type: 'string' } } });
ledgerAccountSchema.index({ type: 1, code: 1 });
ledgerAccountSchema.index({ parentCode: 1 });

ledgerAccountSchema.plugin(tenantPlugin);

module.exports = mongoose.model('LedgerAccount', ledgerAccountSchema);
