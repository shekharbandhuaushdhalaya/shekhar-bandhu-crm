const ledger = require('./ledgerService');
const documentPosting = require('./documentPostingService');
const { cogsEnabled } = require('../utils/featureFlags');

/**
 * Cost of goods sold and inventory relief.
 *
 * The cost of a dispatched lot is the lot's own recorded purchase rate, never an
 * average and never a fallback to a selling price: a line whose rate basis is not
 * recorded is left uncosted and reported, because a wrong cost in the ledger is worse
 * than a visible gap. See docs/LEDGER_COSTING_DESIGN.md.
 *
 * Everything here posts only when LEDGER_COGS_ENABLED is on. With the flag off the
 * functions return the projection they would have posted and write nothing, which is
 * what the shadow report reads.
 */

const SOURCE = {
  challan: 'challan_cogs',
  salesReturn: 'sales_return_cogs',
  writeOff: 'write_off_cogs',
};

const COGS_KEY = 'cost_of_goods_sold';
const WRITE_OFF_KEY = 'stock_written_off';
const STOCK_KEY = 'stock_finished_goods';

/**
 * Cost of one issued line in paise, or null when the line cannot be costed.
 *
 * The rate is held in ten-thousandths of a paisa so a three-decimal rate keeps its
 * precision, and the line total is rounded to the paisa once. The result is an integer,
 * so a journal is the exact sum of its lines and needs no rounding line.
 */
function lineCostMinor({ purchaseRate, purchaseRateBasis, packing, qty, qtyBoxes } = {}) {
  const rate = Number(purchaseRate);
  const boxes = Math.abs(Number(qty ?? qtyBoxes));
  if (!Number.isFinite(rate) || rate <= 0) return null;
  if (!Number.isFinite(boxes) || boxes <= 0) return null;
  const rateScaled = Math.round(rate * 10000);
  if (!(rateScaled > 0)) return null;
  if (purchaseRateBasis === 'per_box') return Math.round((rateScaled * boxes) / 100);
  if (purchaseRateBasis === 'per_piece') {
    const pieces = Number(packing);
    if (!Number.isFinite(pieces) || pieces <= 0) return null;
    return Math.round((rateScaled * pieces * boxes) / 100);
  }
  return null;
}

/** Splits a document's lines into the cost we know and the cost we refuse to guess. */
function summariseLines(lines = []) {
  let costedMinor = 0;
  const uncosted = [];
  for (const line of lines) {
    const cost = lineCostMinor(line);
    if (cost === null) {
      uncosted.push({
        name: String(line.name || ''),
        batchNo: String(line.batchNo || ''),
        qty: Number(line.qty || 0),
        purchaseRate: Number(line.purchaseRate || 0),
        purchaseRateBasis: String(line.purchaseRateBasis || 'unknown'),
      });
      continue;
    }
    costedMinor += cost;
  }
  return { costedMinor, uncosted };
}

function isEnabled(env) {
  return cogsEnabled(env);
}

/**
 * Posts Dr cost of goods sold / Cr stock for an issue, or returns the projection when
 * the flag is off. Idempotent per source document through the ledger's
 * (sourceType, sourceId) index.
 */
async function postIssue({ sourceType, sourceId, date, narration, costedMinor, stockKey = STOCK_KEY, session = null, postedBy = null, enabled }) {
  if (!(costedMinor > 0)) return { posted: false, reason: 'NOTHING_TO_POST', costedMinor: 0 };
  const projection = {
    sourceType,
    sourceId: String(sourceId),
    date,
    narration,
    costedMinor,
    lines: [
      { systemKey: COGS_KEY, debitMinor: costedMinor },
      { systemKey: stockKey, creditMinor: costedMinor },
    ],
  };
  if (!(enabled === undefined ? isEnabled() : enabled)) return { posted: false, reason: 'FLAG_OFF', costedMinor, projection };

  const codes = await documentPosting.codesFor([COGS_KEY, stockKey], session);
  const result = await ledger.postJournal({
    date,
    narration,
    sourceType,
    sourceId: String(sourceId),
    postedBy,
    session,
    lines: [
      { accountCode: codes.get(COGS_KEY), debitMinor: costedMinor, memo: narration },
      { accountCode: codes.get(stockKey), creditMinor: costedMinor, memo: narration },
    ],
  });
  return { posted: true, projection, entry: result.entry, replayed: result.replayed };
}

/** Posts Dr stock / Cr cost of goods sold, the mirror of an issue. */
async function postRelief({ sourceType, sourceId, date, narration, costedMinor, stockKey = STOCK_KEY, session = null, postedBy = null, enabled }) {
  if (!(costedMinor > 0)) return { posted: false, reason: 'NOTHING_TO_POST', costedMinor: 0 };
  const projection = {
    sourceType,
    sourceId: String(sourceId),
    date,
    narration,
    costedMinor,
    lines: [
      { systemKey: stockKey, debitMinor: costedMinor },
      { systemKey: COGS_KEY, creditMinor: costedMinor },
    ],
  };
  if (!(enabled === undefined ? isEnabled() : enabled)) return { posted: false, reason: 'FLAG_OFF', costedMinor, projection };

  const codes = await documentPosting.codesFor([COGS_KEY, stockKey], session);
  const result = await ledger.postJournal({
    date,
    narration,
    sourceType,
    sourceId: String(sourceId),
    postedBy,
    session,
    lines: [
      { accountCode: codes.get(stockKey), debitMinor: costedMinor, memo: narration },
      { accountCode: codes.get(COGS_KEY), creditMinor: costedMinor, memo: narration },
    ],
  });
  return { posted: true, projection, entry: result.entry, replayed: result.replayed };
}

/**
 * A write-off moves the lot's cost out of stock and into the P&L. The reason is part of
 * the narration because a write-off without a reason is not reviewable.
 */
async function postWriteOff({ entry, qty, reason, date = null, sourceId, session = null, postedBy = null, enabled }) {
  const { costedMinor, uncosted } = summariseLines([{
    name: entry?.productName || '',
    batchNo: entry?.batchNo || '',
    qty,
    packing: entry?.packing,
    purchaseRate: entry?.purchaseRate,
    purchaseRateBasis: entry?.purchaseRateBasis,
  }]);
  const narration = `Stock written off: ${String(reason || 'no reason given').slice(0, 200)}`;
  const projection = { sourceType: SOURCE.writeOff, sourceId: String(sourceId), date, narration, costedMinor, uncosted };
  if (!(costedMinor > 0)) return { posted: false, reason: 'NOTHING_TO_POST', projection };
  if (!(enabled === undefined ? isEnabled() : enabled)) return { posted: false, reason: 'FLAG_OFF', costedMinor, projection };

  const codes = await documentPosting.codesFor([WRITE_OFF_KEY, STOCK_KEY], session);
  const result = await ledger.postJournal({
    date: date || new Date(),
    narration,
    sourceType: SOURCE.writeOff,
    sourceId: String(sourceId),
    postedBy,
    session,
    lines: [
      { accountCode: codes.get(WRITE_OFF_KEY), debitMinor: costedMinor, memo: narration },
      { accountCode: codes.get(STOCK_KEY), creditMinor: costedMinor, memo: narration },
    ],
  });
  return { posted: true, projection, entry: result.entry, replayed: result.replayed, uncosted };
}

/** The cost side of a posted sale challan. Transfers move no value between firms. */
async function postChallanCogs({ challan, session = null, postedBy = null, enabled } = {}) {
  if (!challan || challan.challanType !== 'sale') return { posted: false, reason: 'NOT_A_SALE' };
  const { costedMinor, uncosted } = summariseLines(challan.items || []);
  const result = await postIssue({
    sourceType: SOURCE.challan,
    sourceId: challan._id,
    date: challan.date || new Date(),
    narration: `Cost of goods sold for Challan ${challan.challanNo || ''}`.trim(),
    costedMinor,
    session,
    postedBy,
    enabled,
  });
  return { ...result, uncosted };
}

/** Returns put the goods back on the shelf, so they put the cost back too. */
async function postSalesReturnCogs({ salesReturn, session = null, postedBy = null, enabled } = {}) {
  if (!salesReturn) return { posted: false, reason: 'NO_DOCUMENT' };
  const { costedMinor, uncosted } = summariseLines(salesReturn.items || []);
  const result = await postRelief({
    sourceType: SOURCE.salesReturn,
    sourceId: salesReturn._id,
    date: salesReturn.postedAt || salesReturn.date || new Date(),
    narration: `Cost restored on Sales return ${salesReturn.returnNo || ''}`.trim(),
    costedMinor,
    session,
    postedBy,
    enabled,
  });
  return { ...result, uncosted };
}

/**
 * What the flag would have posted for a window, computed from the documents
 * themselves so the report can never disagree with a stale projection. No writes.
 */
function shadowReport({ challans = [], salesReturns = [] } = {}) {
  const rows = [];
  for (const challan of challans) {
    if (challan.challanType !== 'sale') continue;
    const { costedMinor, uncosted } = summariseLines(challan.items || []);
    if (costedMinor > 0 || uncosted.length) {
      rows.push({
        kind: 'sale',
        document: challan.challanNo || String(challan._id),
        date: challan.date || null,
        wouldDebit: COGS_KEY,
        wouldCredit: STOCK_KEY,
        costedMinor,
        uncostedLines: uncosted.length,
        uncosted,
      });
    }
  }
  for (const salesReturn of salesReturns) {
    const { costedMinor, uncosted } = summariseLines(salesReturn.items || []);
    if (costedMinor > 0 || uncosted.length) {
      rows.push({
        kind: 'return',
        document: salesReturn.returnNo || String(salesReturn._id),
        date: salesReturn.postedAt || salesReturn.date || null,
        wouldDebit: STOCK_KEY,
        wouldCredit: COGS_KEY,
        costedMinor,
        uncostedLines: uncosted.length,
        uncosted,
      });
    }
  }
  const wouldPostMinor = rows.reduce(
    (sum, row) => sum + (row.kind === 'sale' ? row.costedMinor : -row.costedMinor),
    0,
  );
  return {
    rows,
    totals: {
      documents: rows.length,
      wouldPostMinor,
      uncostedLines: rows.reduce((sum, row) => sum + row.uncostedLines, 0),
    },
  };
}

/**
 * Average cost per box for each product, in paise, from costed lots only.
 * A product with no costed lot is absent from the map: callers must report the gap
 * rather than treat it as a zero cost.
 */
function productCostIndex(entries = []) {
  const buckets = new Map();
  for (const entry of entries) {
    const key = String(entry.productId || '');
    if (!key) continue;
    const qty = Number(entry.qtyBoxes);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const costMinor = lineCostMinor(entry);
    if (costMinor === null) continue;
    const bucket = buckets.get(key) || { costMinor: 0, qty: 0 };
    bucket.costMinor += costMinor;
    bucket.qty += qty;
    buckets.set(key, bucket);
  }
  const index = new Map();
  for (const [key, bucket] of buckets) {
    index.set(key, bucket.qty > 0 ? bucket.costMinor / bucket.qty : null);
  }
  return index;
}

/** The account code this firm uses for a system key, so a renumbered chart still posts. */
async function codeFor(systemKey, session = null) {
  const codes = await documentPosting.codesFor([systemKey], session);
  return codes.get(systemKey);
}

module.exports = {
  SOURCE,
  COGS_KEY,
  WRITE_OFF_KEY,
  STOCK_KEY,
  lineCostMinor,
  summariseLines,
  productCostIndex,
  codeFor,
  isEnabled,
  postIssue,
  postRelief,
  postWriteOff,
  postChallanCogs,
  postSalesReturnCogs,
  shadowReport,
};
