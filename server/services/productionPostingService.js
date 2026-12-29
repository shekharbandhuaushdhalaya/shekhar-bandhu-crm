const JournalEntry = require('../models/JournalEntry');
const ledger = require('./ledgerService');
const documentPosting = require('./documentPostingService');
const { productionPostingEnabled } = require('../utils/featureFlags');
const { mulMinor, toMinor } = require('../utils/money');

/**
 * Work-in-progress and finished-goods postings for manufacturing.
 *
 * Material issued to a batch leaves raw or packing stock and becomes work in progress;
 * the completed batch leaves work in progress and becomes finished goods. Without both,
 * the stock accounts only ever grow and cost of sales relief credits inventory that was
 * never received. See docs/LEDGER_PRODUCTION_DESIGN.md.
 *
 * Labour and overhead absorption is deliberately not posted: the batch records a figure
 * the factory typed, and no payment journal ever debited an overhead expense, so posting
 * it would assert an expense rather than evidence one. The accountant's options are in
 * section 6 of the design.
 */

const SOURCE = {
  materialIssue: 'production_material_issue',
  receipt: 'production_receipt',
};

const WIP_KEY = 'stock_work_in_progress';
const FINISHED_KEY = 'stock_finished_goods';
const RAW_KEY = 'stock_raw_material';
const PACKING_KEY = 'stock_packing_material';

/** The stock bucket a consumed material came out of, by the material's own type. */
function stockKeyForMaterialType(materialType) {
  return String(materialType || '').toLowerCase() === 'packaging' ? PACKING_KEY : RAW_KEY;
}

/**
 * The material issued to a batch, grouped by the stock account it came from, in paise.
 *
 * A line whose lot rate is missing is not guessed: it is reported in `uncosted` so the
 * gap is visible in the shadow report instead of landing as a wrong number in WIP.
 */
function summariseIssue(consumed = []) {
  const byStockKey = new Map();
  const uncosted = [];
  for (const line of consumed) {
    const qty = Number(line.qtyConsumed || 0);
    if (!(qty > 0)) continue;
    const rate = Number(line.purchaseRate);
    const materialType = line.materialType || line.rawMaterialType || '';
    if (!Number.isFinite(rate) || rate <= 0) {
      uncosted.push({
        rawMaterialId: String(line.rawMaterialId || ''),
        batchNo: String(line.batchNo || ''),
        qty,
        materialType: String(materialType),
      });
      continue;
    }
    const key = stockKeyForMaterialType(materialType);
    byStockKey.set(key, (byStockKey.get(key) || 0) + mulMinor(qty, rate));
  }
  let costedMinor = 0;
  for (const amount of byStockKey.values()) costedMinor += amount;
  return { costedMinor, byStockKey, uncosted };
}

function isEnabled(env) {
  return productionPostingEnabled(env);
}

/**
 * Dr work in progress / Cr raw and packing stock for one verified dispensing record.
 * Idempotent on the dispensing id, so verifying twice cannot post twice.
 */
async function postMaterialIssue({ batch, dispensing, lines, date, session = null, postedBy = null, enabled } = {}) {
  const { costedMinor, byStockKey, uncosted } = summariseIssue(lines);
  const sourceId = String(dispensing?._id || '');
  const narration = `Material issued to batch ${batch?.batchNo || ''}`.trim();
  const projection = {
    sourceType: SOURCE.materialIssue,
    sourceId,
    date,
    narration,
    costedMinor,
    lines: [
      { systemKey: WIP_KEY, debitMinor: costedMinor },
      ...[...byStockKey.entries()].map(([systemKey, amount]) => ({ systemKey, creditMinor: amount })),
    ],
    uncosted,
  };
  if (!(costedMinor > 0)) return { posted: false, reason: 'NOTHING_TO_POST', costedMinor: 0, uncosted };
  if (!sourceId) return { posted: false, reason: 'SOURCE_REQUIRED', costedMinor, projection, uncosted };
  if (!(enabled === undefined ? isEnabled() : enabled)) return { posted: false, reason: 'FLAG_OFF', costedMinor, projection, uncosted };

  const keys = [WIP_KEY, ...byStockKey.keys()];
  const codes = await documentPosting.codesFor(keys, session);
  const journalLines = [
    { accountCode: codes.get(WIP_KEY), debitMinor: costedMinor, memo: narration },
    ...[...byStockKey.entries()].map(([systemKey, amount]) => ({
      accountCode: codes.get(systemKey),
      creditMinor: amount,
      memo: narration,
    })),
  ];
  const result = await ledger.postJournal({
    date: date || new Date(),
    narration,
    sourceType: SOURCE.materialIssue,
    sourceId,
    postedBy,
    session,
    lines: journalLines,
  });
  return { posted: true, projection, costedMinor, entry: result.entry, replayed: result.replayed, uncosted };
}

/**
 * Dr finished goods / Cr work in progress for a completed batch, at material cost.
 *
 * The amount is the batch's own material cost, which is the sum of its issues, so a
 * completed batch leaves WIP at zero. Overhead and job work are excluded on purpose:
 * see the design, section 6.3.
 */
async function postReceipt({ batch, date, session = null, postedBy = null, enabled } = {}) {
  const costedMinor = toMinor(Number(batch?.rawMaterialCost || 0));
  const sourceId = String(batch?._id || '');
  const narration = `Finished goods received from batch ${batch?.batchNo || ''}`.trim();
  const projection = {
    sourceType: SOURCE.receipt,
    sourceId,
    date,
    narration,
    costedMinor,
    lines: [
      { systemKey: FINISHED_KEY, debitMinor: costedMinor },
      { systemKey: WIP_KEY, creditMinor: costedMinor },
    ],
  };
  if (!(costedMinor > 0)) return { posted: false, reason: 'NOTHING_TO_POST', costedMinor: 0 };
  if (!sourceId) return { posted: false, reason: 'SOURCE_REQUIRED', costedMinor, projection };
  if (!(enabled === undefined ? isEnabled() : enabled)) return { posted: false, reason: 'FLAG_OFF', costedMinor, projection };

  const codes = await documentPosting.codesFor([FINISHED_KEY, WIP_KEY], session);
  const result = await ledger.postJournal({
    date: date || new Date(),
    narration,
    sourceType: SOURCE.receipt,
    sourceId,
    postedBy,
    session,
    lines: [
      { accountCode: codes.get(FINISHED_KEY), debitMinor: costedMinor, memo: narration },
      { accountCode: codes.get(WIP_KEY), creditMinor: costedMinor, memo: narration },
    ],
  });
  return { posted: true, projection, costedMinor, entry: result.entry, replayed: result.replayed };
}

/**
 * Reverses the material issues of a cancelled batch, one reversal per issue journal so
 * each original keeps its own audit trail. A cancellation inside a locked period throws,
 * which is correct: the period has to be reopened or the reversal done by hand.
 */
async function reverseMaterialIssues({ batch, dispensingIds = [], reason, session = null, postedBy = null, enabled } = {}) {
  if (!(enabled === undefined ? isEnabled() : enabled)) return { reversed: [], reason: 'FLAG_OFF' };
  if (!dispensingIds.length) return { reversed: [], reason: 'NOTHING_TO_REVERSE' };
  const entries = await JournalEntry.find({
    sourceType: SOURCE.materialIssue,
    sourceId: { $in: dispensingIds.map(String) },
    status: 'posted',
  }).session(session).select('_id sourceId').limit(500).lean();
  const reversed = [];
  for (const entry of entries) {
    const result = await ledger.reverseJournal(entry._id, {
      reason: reason || `Batch ${batch?.batchNo || ''} cancelled`,
      postedBy,
      session,
    });
    reversed.push(String(result.entry?._id || entry._id));
  }
  return { reversed };
}

/** What the flag would post for a window, computed from the documents. No writes. */
function shadowReport({ batches = [], dispensingsByBatch = new Map() } = {}) {
  const rows = [];
  for (const batch of batches) {
    const dispensings = dispensingsByBatch.get(String(batch._id)) || [];
    const consumed = (batch.ingredientsConsumed || []).map(line => {
      const dispensing = dispensings.find(record =>
        (record.items || []).some(item => String(item.rawMaterialEntryId) === String(line.rawMaterialEntryId)));
      return {
        ...line,
        materialType: dispensing?.items?.find(item =>
          String(item.rawMaterialEntryId) === String(line.rawMaterialEntryId))?.materialType || line.materialType,
        purchaseRate: line.purchaseRate ?? dispensing?.items?.find(item =>
          String(item.rawMaterialEntryId) === String(line.rawMaterialEntryId))?.purchaseRate,
      };
    });
    const { costedMinor, byStockKey, uncosted } = summariseIssue(consumed);
    const receiptMinor = toMinor(Number(batch.rawMaterialCost || 0));
    if (!costedMinor && !uncosted.length && !receiptMinor) continue;
    rows.push({
      batch: batch.batchNo || String(batch._id),
      status: batch.status || '',
      date: batch.endDate || batch.startDate || null,
      issue: {
        wouldDebit: WIP_KEY,
        wouldCredit: Object.fromEntries(byStockKey),
        costedMinor,
        uncostedLines: uncosted.length,
        uncosted,
      },
      receipt: batch.status === 'completed'
        ? { wouldDebit: FINISHED_KEY, wouldCredit: WIP_KEY, costedMinor: receiptMinor }
        : null,
    });
  }
  return {
    rows,
    totals: {
      batches: rows.length,
      wouldIssueMinor: rows.reduce((sum, row) => sum + row.issue.costedMinor, 0),
      wouldReceiveMinor: rows.reduce((sum, row) => sum + (row.receipt ? row.receipt.costedMinor : 0), 0),
      uncostedLines: rows.reduce((sum, row) => sum + row.issue.uncostedLines, 0),
    },
  };
}

module.exports = {
  SOURCE,
  WIP_KEY,
  FINISHED_KEY,
  RAW_KEY,
  PACKING_KEY,
  stockKeyForMaterialType,
  summariseIssue,
  isEnabled,
  postMaterialIssue,
  postReceipt,
  reverseMaterialIssues,
  shadowReport,
};
