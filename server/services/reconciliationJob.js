const ReconciliationRun = require('../models/ReconciliationRun');
const Decision = require('../models/Decision');
const DecisionPolicy = require('../models/DecisionPolicy');
const decisionService = require('./decisionService');
const { reconcileInventory } = require('../utils/inventoryReconciliation');
const { registerJobHandler } = require('./jobQueue');

const SUBJECT_TYPE = 'reconciliation';
const SAMPLE_LIMIT = 10;

function summarize(report) {
  return {
    ok: report.ok,
    complete: report.complete,
    truncated: report.truncated,
    checked: {
      inventorySlots: report.checkedInventorySlots,
      rawMaterialLots: report.checkedRawMaterialLots,
      ledgerRows: report.checkedLedgerRows,
      rawMaterialLedgerRows: report.checkedRawMaterialLedgerRows,
      finalizedChallans: report.checkedFinalizedChallans,
    },
    counts: {
      inventory: report.discrepancyCounts.inventory,
      rawMaterials: report.discrepancyCounts.rawMaterials,
      orphanChallans: report.discrepancyCounts.orphanPostedChallans,
    },
    sample: report.discrepancies.slice(0, SAMPLE_LIMIT),
  };
}

/**
 * Runs the read-only report and writes down what it found. Drift is never repaired here: a
 * number that moved on its own needs somebody to say which side was right.
 */
async function runReconciliation({ triggeredBy = 'schedule', now = new Date(), reconcile = reconcileInventory } = {}) {
  const startedAt = now;
  const run = await ReconciliationRun.create({ startedAt, triggeredBy });
  try {
    const report = await reconcile({ limit: 2000 });
    const summary = summarize(report);
    const findings = summary.counts.inventory + summary.counts.rawMaterials + (summary.counts.orphanChallans || 0);
    let decisionId = null;

    if (findings > 0) {
      const open = await Decision.exists({
        type: SUBJECT_TYPE,
        status: { $in: ['pending', 'auto_approved'] },
      });
      if (!open) {
        const policy = await DecisionPolicy.findOne({ subjectType: SUBJECT_TYPE, isActive: true }).sort({ updatedAt: -1 });
        const decision = await decisionService.createRequest({
          type: SUBJECT_TYPE,
          subjectModel: 'ReconciliationRun',
          subjectId: run._id,
          subjectLabel: `Stock drift: ${summary.counts.inventory} finished slots, ${summary.counts.rawMaterials} raw lots`,
          amount: 0,
          evidence: {
            counts: summary.counts,
            checked: summary.checked,
            truncated: summary.truncated,
            sample: summary.sample,
            options: ['correct the ledger', 'correct the lots', 'leave it and record why'],
          },
          policy,
        });
        decisionId = decision._id;
      }
    }

    run.set({
      finishedAt: new Date(),
      durationMs: Date.now() - startedAt.getTime(),
      ok: summary.ok,
      complete: summary.complete,
      truncated: summary.truncated,
      checked: summary.checked,
      counts: summary.counts,
      sample: summary.sample,
      decisionId,
    });
    await run.save();
    return { runId: run._id, ...summary, decisionId };
  } catch (err) {
    run.set({ finishedAt: new Date(), durationMs: Date.now() - startedAt.getTime(), ok: false, error: err.message });
    await run.save();
    throw err;
  }
}

registerJobHandler('inventory.reconcile', async () => runReconciliation({ triggeredBy: 'schedule' }));

module.exports = { SUBJECT_TYPE, SAMPLE_LIMIT, summarize, runReconciliation };
