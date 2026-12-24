const documentPosting = require('./documentPostingService');
const ledger = require('./ledgerService');
const cogs = require('./cogsService');
const { stocktakePostingEnabled } = require('../utils/featureFlags');

/**
 * A completed stocktake changes stock. Without a journal that change lives only in
 * `InventoryEntry`, so the value of the difference never reaches the P&L and the balance
 * sheet disagrees with the warehouse. This service posts the difference.
 *
 * Valuation is the lot's own purchase rate, through the same helper cost of goods sold uses:
 * a rate whose unit basis is unknown returns null rather than a guessed number, and the
 * line is reported as uncosted instead of posted at zero.
 */

const SOURCE = { variance: 'stocktake_variance' };
const VARIANCE_KEY = 'stock_written_off';
const STOCK_KEY = 'stock_finished_goods';

function isEnabled(env) {
  return stocktakePostingEnabled(env);
}

/**
 * Splits the counted lines into the value of what is missing and the value of what is
 * extra. Shortages and surpluses are summed separately so the narration can say which
 * happened; they net into one entry because a single count is one event.
 */
function summariseVariance(lines = []) {
  let shortfallMinor = 0;
  let surplusMinor = 0;
  const uncosted = [];
  for (const line of lines) {
    const qty = Number(line.qty || 0);
    if (!Number.isFinite(qty) || Math.abs(qty) < 0.0001) continue;
    const cost = cogs.lineCostMinor({
      purchaseRate: line.purchaseRate,
      purchaseRateBasis: line.purchaseRateBasis,
      packing: line.packing,
      qty,
    });
    if (cost === null) {
      uncosted.push({
        name: String(line.name || ''),
        batchNo: String(line.batchNo || ''),
        qty,
        purchaseRate: Number(line.purchaseRate || 0),
        purchaseRateBasis: String(line.purchaseRateBasis || 'unknown'),
      });
      continue;
    }
    if (qty > 0) surplusMinor += cost;
    else shortfallMinor += cost;
  }
  return { shortfallMinor, surplusMinor, uncosted };
}

function narrationFor(stocktake, summarised) {
  const parts = [`Stocktake ${stocktake.stocktakeNo || ''}`.trim()];
  if (stocktake.warehouseName) parts.push(stocktake.warehouseName);
  if (summarised.shortfallMinor > 0) parts.push(`short ${ledger.fromMinor(summarised.shortfallMinor)}`);
  if (summarised.surplusMinor > 0) parts.push(`surplus ${ledger.fromMinor(summarised.surplusMinor)}`);
  if (summarised.uncosted.length) parts.push(`${summarised.uncosted.length} line(s) uncosted`);
  return parts.join(': ');
}

/**
 * Posts one entry per stocktake. The ledger's (sourceType, sourceId) index makes a repeat
 * a replay, so completing twice cannot post twice.
 */
async function postStocktakeVariance({
  stocktake,
  lines = [],
  date = null,
  session = null,
  postedBy = null,
  enabled,
} = {}) {
  if (!stocktake) return { posted: false, reason: 'NO_DOCUMENT' };
  const summarised = summariseVariance(lines);
  const projection = {
    sourceType: SOURCE.variance,
    sourceId: String(stocktake._id || ''),
    date,
    shortfallMinor: summarised.shortfallMinor,
    surplusMinor: summarised.surplusMinor,
    uncosted: summarised.uncosted,
  };
  if (!(summarised.shortfallMinor > 0) && !(summarised.surplusMinor > 0)) {
    return { posted: false, reason: 'NOTHING_TO_POST', projection };
  }
  if (!(enabled === undefined ? isEnabled() : enabled)) {
    return { posted: false, reason: 'FLAG_OFF', projection };
  }

  const codes = await documentPosting.codesFor([VARIANCE_KEY, STOCK_KEY], session);
  const narration = narrationFor(stocktake, summarised);
  const entries = [];
  if (summarised.shortfallMinor > 0) {
    entries.push({ accountCode: codes.get(VARIANCE_KEY), debitMinor: summarised.shortfallMinor, memo: narration });
    entries.push({ accountCode: codes.get(STOCK_KEY), creditMinor: summarised.shortfallMinor, memo: narration });
  }
  if (summarised.surplusMinor > 0) {
    entries.push({ accountCode: codes.get(STOCK_KEY), debitMinor: summarised.surplusMinor, memo: narration });
    entries.push({ accountCode: codes.get(VARIANCE_KEY), creditMinor: summarised.surplusMinor, memo: narration });
  }

  const result = await ledger.postJournal({
    date: date || stocktake.completedAt || new Date(),
    narration,
    sourceType: SOURCE.variance,
    sourceId: String(stocktake._id),
    lines: entries,
    postedBy,
    session,
  });
  return { posted: true, projection, entry: result.entry, replayed: result.replayed, uncosted: summarised.uncosted };
}

module.exports = {
  SOURCE,
  VARIANCE_KEY,
  STOCK_KEY,
  isEnabled,
  summariseVariance,
  postStocktakeVariance,
};
