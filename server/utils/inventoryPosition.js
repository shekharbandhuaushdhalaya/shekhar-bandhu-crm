/**
 * Finished-goods inventory position by stock status.
 *
 * Pure functions over tenant-scoped InventoryEntry rows. Never repairs data and never infers
 * a missing cost or currency:
 * - A lot is "costed" only when purchaseRate is a positive number AND its unit basis is recorded.
 * - InventoryEntry stores no currency, so any recorded cost is reported with
 *   currencyBasis 'not_recorded' and must not be treated as a currency-specific value.
 */

const STATUSES = ['saleable', 'awaiting_release', 'qc_held', 'quarantined', 'recalled', 'expired'];

// Most restrictive condition wins, so a recalled or expired lot can never show as saleable.
function classifyLot(entry, { now = new Date(), recalledBatchIds = new Set() } = {}) {
  if (entry.productionBatchId && recalledBatchIds.has(String(entry.productionBatchId))) return 'recalled';
  if (entry.expiryDate && new Date(entry.expiryDate).getTime() < now.getTime()) return 'expired';
  if (entry.qcStatus === 'rejected') return 'quarantined';
  if (entry.qcStatus !== 'approved') return 'qc_held';
  if (entry.marketReleased === false) return 'awaiting_release';
  return 'saleable';
}

function lotCost(entry) {
  const rate = Number(entry.purchaseRate);
  const qty = Number(entry.qtyBoxes);
  if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(qty)) return null;
  if (entry.purchaseRateBasis === 'per_box') return rate * qty;
  if (entry.purchaseRateBasis === 'per_piece') {
    const packing = Number(entry.packing);
    return Number.isFinite(packing) && packing > 0 ? rate * packing * qty : null;
  }
  return null; // 'unknown' or missing basis: do not infer
}

function summarizeInventoryPosition(entries = [], options = {}) {
  const statuses = Object.fromEntries(STATUSES.map(status => [status, {
    lots: 0, qtyBoxes: 0, costedLots: 0, uncostedLots: 0, uncostedQtyBoxes: 0, recordedCostPaise: 0
  }]));
  const anomalies = { negativeQtyLots: 0, nonFiniteQtyLots: 0, negativeQtyBoxes: 0 };

  for (const entry of entries) {
    const qty = Number(entry.qtyBoxes);
    if (!Number.isFinite(qty)) { anomalies.nonFiniteQtyLots += 1; continue; }
    if (qty < 0) { anomalies.negativeQtyLots += 1; anomalies.negativeQtyBoxes += qty; continue; }
    if (qty === 0) continue;
    const bucket = statuses[classifyLot(entry, options)];
    bucket.lots += 1;
    bucket.qtyBoxes += qty;
    const cost = lotCost(entry);
    if (cost === null) {
      bucket.uncostedLots += 1;
      bucket.uncostedQtyBoxes += qty;
    } else {
      bucket.costedLots += 1;
      bucket.recordedCostPaise += Math.round(cost * 100);
    }
  }

  const round4 = value => Number(value.toFixed(4));
  const result = {};
  let anyUncosted = false;
  for (const status of STATUSES) {
    const bucket = statuses[status];
    if (bucket.uncostedLots > 0) anyUncosted = true;
    result[status] = {
      lots: bucket.lots,
      qtyBoxes: round4(bucket.qtyBoxes),
      costedLots: bucket.costedLots,
      uncostedLots: bucket.uncostedLots,
      uncostedQtyBoxes: round4(bucket.uncostedQtyBoxes),
      // Cost of costed lots only. Null when no lot in this status has a verified cost basis.
      recordedCost: bucket.costedLots > 0 ? Number((bucket.recordedCostPaise / 100).toFixed(2)) : null
    };
  }
  return {
    unit: 'boxes',
    statuses: result,
    valuation: {
      currencyBasis: 'not_recorded',
      status: anyUncosted ? 'partial_uncosted_stock_present' : 'all_lots_costed',
      note: 'Recorded cost covers only lots with a positive purchase rate and a recorded unit basis. Uncosted stock is never valued or estimated, and no currency is recorded on stock lots.'
    },
    anomalies: { ...anomalies, negativeQtyBoxes: round4(anomalies.negativeQtyBoxes) }
  };
}

module.exports = { classifyLot, lotCost, summarizeInventoryPosition, STATUSES };
