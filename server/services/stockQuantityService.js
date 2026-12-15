const { baseFromBoxes } = require('../utils/boxQuantity');
const InventoryEntry = require('../models/InventoryEntry');
const StockLedger = require('../models/StockLedger');

/**
 * Stock is recorded in boxes with a per-item packing size, so the canonical quantity is
 * pieces: boxes x packing. Rows written before baseQty existed carry only the box figure,
 * so every reader goes through here and never multiplies on its own.
 */

function baseQtyOf(row) {
  if (!row) return 0;
  if (row.baseQty !== undefined && row.baseQty !== null) return Number(row.baseQty);
  return baseFromBoxes(row.qtyBoxes, row.packing);
}

function balanceBaseQtyOf(ledgerRow) {
  if (!ledgerRow) return 0;
  if (ledgerRow.balanceBaseQty !== undefined && ledgerRow.balanceBaseQty !== null) return Number(ledgerRow.balanceBaseQty);
  return baseFromBoxes(ledgerRow.balanceBoxes, ledgerRow.packing);
}

function isAmbiguous(row) {
  return baseQtyOf(row) === null;
}

/**
 * Compares the stock slots against the ledger for one product in one warehouse. A
 * non-zero drift means one side was written without the other, which is exactly the class
 * of bug a unit migration introduces.
 */
async function reconcile({ productId, warehouseId }) {
  const filter = { productId, warehouseId };
  const [entries, lastLedger] = await Promise.all([
    InventoryEntry.find(filter).limit(5000).lean(),
    StockLedger.findOne(filter).sort({ createdAt: -1, _id: -1 }).lean(),
  ]);

  const entryBaseQty = entries.reduce((total, entry) => total + (baseQtyOf(entry) || 0), 0);
  const ledgerBaseQty = balanceBaseQtyOf(lastLedger) || 0;
  const ambiguousEntries = entries.filter(isAmbiguous).length;

  return {
    entryBaseQty,
    ledgerBaseQty,
    drift: entryBaseQty - ledgerBaseQty,
    ambiguousEntries,
    entryCount: entries.length,
  };
}

module.exports = { baseQtyOf, balanceBaseQtyOf, isAmbiguous, reconcile };
