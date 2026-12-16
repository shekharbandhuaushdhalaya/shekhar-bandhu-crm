const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

const lineSchema = new mongoose.Schema({
  accountCode: { type: String, required: true, trim: true, uppercase: true },
  accountName: { type: String, default: '', trim: true },
  debitMinor: { type: Number, default: 0, min: 0 },
  creditMinor: { type: Number, default: 0, min: 0 },
  memo: { type: String, default: '', maxlength: 300 },
}, { _id: false });

/**
 * A journal entry is immutable once posted. Corrections are made by posting a reversal,
 * never by editing history: an auditor has to be able to replay the books from the
 * journals alone, and an editable journal cannot be replayed.
 *
 * Amounts are integers in minor units (paise). Floating point rupees in a ledger produce
 * a trial balance that is off by a few paise and nobody can find where.
 */
const journalEntrySchema = new mongoose.Schema({
  entryNo: { type: String, required: true, trim: true },
  date: { type: Date, required: true },
  narration: { type: String, default: '', maxlength: 500 },
  sourceType: { type: String, default: 'manual', trim: true },
  sourceId: { type: String, default: '', trim: true },
  lines: { type: [lineSchema], required: true },
  totalMinor: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['posted', 'reversed'], default: 'posted' },
  postedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  postedAt: { type: Date, default: Date.now },
  reversedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'JournalEntry', default: null },
  reverses: { type: mongoose.Schema.Types.ObjectId, ref: 'JournalEntry', default: null },
  voidReason: { type: String, default: '', maxlength: 500 },
  // Tamper evidence: a hash over the entry's own content.
  hash: { type: String, default: '' },
}, { timestamps: true });

journalEntrySchema.index({ entryNo: 1 }, { unique: true });
// One posting per source document; a retried webhook cannot double-post an invoice.
// Only documents carry a source id. Manual journals leave it empty and must not collide
// with each other, so the uniqueness applies to real source ids only.
journalEntrySchema.index(
  { sourceType: 1, sourceId: 1 },
  { unique: true, partialFilterExpression: { sourceId: { $type: 'string', $gt: '' } } },
);
journalEntrySchema.index({ date: 1, status: 1 });
journalEntrySchema.index({ 'lines.accountCode': 1, date: 1 });

journalEntrySchema.pre('save', function rejectEditOfPosted() {
  if (!this.isNew && this.isModified() && !this.isModified('status')) {
    throw new Error('A posted journal entry is immutable; reverse it instead');
  }
});

journalEntrySchema.plugin(tenantPlugin);

module.exports = mongoose.model('JournalEntry', journalEntrySchema);
