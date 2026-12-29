const documentPosting = require('./documentPostingService');
const PurchaseOrder = require('../models/PurchaseOrder');
const ledger = require('./ledgerService');
const { grnAccrualEnabled } = require('../utils/featureFlags');
const { mulMinor } = require('../utils/money');

/**
 * Goods received, not yet invoiced.
 *
 * A verified GRN puts stock on the shelf. Without an accrual the payable appears only when the
 * supplier's invoice arrives, so between the two the balance sheet shows stock with nobody owed
 * for it. This service books the other side: stock in, accrual up. The purchase invoice that
 * names the GRN then clears the accrual instead of debiting stock a second time.
 *
 * Valuation comes from the purchase order line with the same name. A GRN line the order cannot
 * price is reported as uncosted, never accrued at zero.
 */

const SOURCE = { accrual: 'grn_accrual' };
const ACCRUAL_KEY = 'grn_accrual';
const DEFAULT_BUCKET = 'stock_finished_goods';

/** Same bucket rule the purchase invoice uses, so the two post to the same account. */
function bucketKeyForItem(item) {
  const type = String(item.itemType || '').toLowerCase();
  if (type === 'packaging') return 'stock_packing_material';
  if (type === 'raw_material' || type === 'excipient' || item.rawMaterialId) return 'stock_raw_material';
  if (type === 'consumable') return 'cost_raw_material';
  return DEFAULT_BUCKET;
}

function normaliseName(value) {
  return String(value || '').trim().toLowerCase();
}

/**
 * Prices the accepted quantity of every line. The order's own `unitPrice` is used, never the
 * invoice's, because the invoice has not arrived yet - that is the whole point of an accrual.
 */
function buildAccrual(grn, po) {
  const priceByName = new Map();
  for (const line of po?.items || []) {
    const name = normaliseName(line.name);
    const rate = Number(line.unitPrice);
    if (name && Number.isFinite(rate) && rate > 0) priceByName.set(name, rate);
  }

  const buckets = new Map();
  let netMinor = 0;
  const uncosted = [];
  for (const item of grn?.items || []) {
    const qty = Number(item.qtyAccepted || 0);
    if (!(qty > 0)) continue;
    const rate = priceByName.get(normaliseName(item.name));
    if (!rate) {
      uncosted.push({ name: String(item.name || ''), qty, reason: 'NO_ORDER_PRICE' });
      continue;
    }
    const minor = mulMinor(qty, rate);
    if (!(minor > 0)) continue;
    const key = bucketKeyForItem(item);
    buckets.set(key, (buckets.get(key) || 0) + minor);
    netMinor += minor;
  }
  return { netMinor, buckets, uncosted };
}

/**
 * Posts the accrual once per GRN. Verification is the moment the receipt becomes a liability,
 * so the call sits inside that transaction.
 */
async function postGrnAccrual({ grn, po = null, date = null, session = null, postedBy = null, enabled } = {}) {
  if (!grn) return { posted: false, reason: 'NO_DOCUMENT' };
  const flagOn = enabled === undefined ? grnAccrualEnabled() : enabled;
  let priced = buildAccrual(grn, po);
  const projection = {
    sourceType: SOURCE.accrual,
    sourceId: String(grn._id || ''),
    netMinor: priced.netMinor,
    uncosted: priced.uncosted,
  };
  // The flag is checked before the order is read: an environment that has not switched the
  // accrual on should not pay for a query it will not use. Value appears in the projection
  // only when the caller already had the order in hand.
  if (!flagOn) return { posted: false, reason: 'FLAG_OFF', projection };
  if (!po) {
    priced = buildAccrual(grn, await PurchaseOrder.findById(grn.poId).session(session).lean());
    projection.netMinor = priced.netMinor;
    projection.uncosted = priced.uncosted;
  }
  if (!(priced.netMinor > 0)) return { posted: false, reason: 'NOTHING_TO_POST', projection };

  const keys = [...new Set([ACCRUAL_KEY, ...priced.buckets.keys()])];
  const codes = await documentPosting.codesFor(keys, session);
  const narration = `Goods received not invoiced: ${grn.grnNo || ''}${grn.vendorName ? ` from ${grn.vendorName}` : ''}`;
  const lines = [
    ...[...priced.buckets.entries()].map(([key, minor]) => ({
      accountCode: codes.get(key),
      debitMinor: minor,
      memo: grn.grnNo || '',
    })),
    { accountCode: codes.get(ACCRUAL_KEY), creditMinor: priced.netMinor, memo: narration },
  ];

  const result = await ledger.postJournal({
    date: date || grn.verifiedAt || grn.receivedDate || new Date(),
    narration,
    sourceType: SOURCE.accrual,
    sourceId: String(grn._id),
    lines,
    postedBy,
    session,
  });

  if (!result.replayed) {
    grn.accruedMinor = priced.netMinor;
    grn.accruedAt = new Date();
  }
  return { posted: true, projection, entry: result.entry, replayed: result.replayed, uncosted: priced.uncosted };
}

/**
 * The lines a purchase invoice uses to clear an accrual. The caller decides how much of the
 * invoice's net value the accrual covers; this is only the debit.
 */
function clearingLine(codes, minor) {
  return { accountCode: codes.get(ACCRUAL_KEY), debitMinor: minor, memo: '' };
}

module.exports = {
  SOURCE,
  ACCRUAL_KEY,
  bucketKeyForItem,
  buildAccrual,
  postGrnAccrual,
  clearingLine,
};
