const mongoose = require('mongoose');
const tenantPlugin = require('../utils/tenantPlugin');

/**
 * One row per reconciliation pass. The report itself is derived from the lots and the ledger,
 * so this is not a cache of stock: it is the record that somebody checked, when, and what they
 * found. Without it a drift found in March and a drift found today look the same.
 */
const reconciliationRunSchema = new mongoose.Schema({
  startedAt: { type: Date, required: true },
  finishedAt: { type: Date, default: null },
  durationMs: { type: Number, default: 0 },
  ok: { type: Boolean, default: false },
  complete: { type: Boolean, default: true },
  truncated: { type: Boolean, default: false },
  checked: {
    inventorySlots: { type: Number, default: 0 },
    rawMaterialLots: { type: Number, default: 0 },
    ledgerRows: { type: Number, default: 0 },
    rawMaterialLedgerRows: { type: Number, default: 0 },
    finalizedChallans: { type: Number, default: 0 },
  },
  counts: {
    inventory: { type: Number, default: 0 },
    rawMaterials: { type: Number, default: 0 },
    orphanChallans: { type: Number, default: null },
  },
  sample: { type: [mongoose.Schema.Types.Mixed], default: [] },
  triggeredBy: { type: String, enum: ['schedule', 'manual'], default: 'schedule' },
  decisionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Decision', default: null },
  error: { type: String, default: '' },
}, { timestamps: true });

reconciliationRunSchema.index({ createdAt: -1 });

reconciliationRunSchema.plugin(tenantPlugin);

module.exports = mongoose.models.ReconciliationRun || mongoose.model('ReconciliationRun', reconciliationRunSchema);
