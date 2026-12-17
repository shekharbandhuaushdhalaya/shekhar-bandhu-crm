const Product = require('../models/Product');
const InventoryEntry = require('../models/InventoryEntry');
const { baseQtyOf } = require('./stockQuantityService');
const { baseFromBoxes } = require('../utils/boxQuantity');

/**
 * `Product.stockLevel` is a legacy cache. Every writer moves it in boxes — receipts,
 * challans, production, GRNs, write-offs, adjustments — while the reorder rule, the low-stock
 * alerts and the analytics compare it against `minReorder` as if it were pieces. And a product
 * whose lots carry different packing sizes cannot be summed in boxes at all.
 *
 * This module does not change the unit. It measures which unit the stored field is actually in,
 * per product, so the migration can be decided on evidence instead of assumption.
 */

const MAX_PRODUCTS = 500;
const MAX_ENTRIES = 50000;

function classify(stored, boxes, pieces, ambiguous) {
  if (ambiguous) return 'ambiguous';
  const near = (a, b) => Math.abs(a - b) <= Math.max(0.01, Math.abs(b) * 0.001);
  if (near(stored, boxes) && near(stored, pieces)) return 'same';
  if (near(stored, pieces)) return 'pieces';
  if (near(stored, boxes)) return 'boxes';
  return 'neither';
}

/**
 * What each product's lots actually hold, in both units, next to what the cache says.
 * A product with a lot whose packing is unknown cannot be converted, and is reported as
 * ambiguous rather than being counted as zero.
 */
async function stockLevelAudit({ limit = MAX_PRODUCTS } = {}) {
  const products = await Product.find({}).select('_id name sku stockLevel minReorder').limit(Math.min(limit, MAX_PRODUCTS)).lean();
  const ids = products.map((row) => row._id);
  const entries = await InventoryEntry.find({ productId: { $in: ids } })
    .select('productId qtyBoxes packing baseQty qcStatus marketReleased')
    .limit(MAX_ENTRIES)
    .lean();

  const totals = new Map();
  for (const entry of entries) {
    const key = String(entry.productId);
    const row = totals.get(key) || { boxes: 0, pieces: 0, sellablePieces: 0, ambiguous: 0, lots: 0 };
    const base = baseQtyOf(entry);
    row.lots += 1;
    row.boxes += Number(entry.qtyBoxes || 0);
    if (base === null) row.ambiguous += 1;
    else {
      row.pieces += base;
      if (entry.qcStatus === 'approved' && entry.marketReleased === true) row.sellablePieces += base;
    }
    totals.set(key, row);
  }

  const rows = products.map((product) => {
    const total = totals.get(String(product._id)) || { boxes: 0, pieces: 0, sellablePieces: 0, ambiguous: 0, lots: 0 };
    const stored = Number(product.stockLevel || 0);
    return {
      productId: product._id,
      name: product.name,
      sku: product.sku || '',
      minReorder: Number(product.minReorder || 0),
      stored,
      lotBoxes: Number(total.boxes.toFixed(4)),
      lotPieces: Number(total.pieces.toFixed(4)),
      sellablePieces: Number(total.sellablePieces.toFixed(4)),
      lots: total.lots,
      ambiguousLots: total.ambiguous,
      verdict: classify(stored, total.boxes, total.pieces, total.ambiguous),
    };
  });

  const summary = rows.reduce((acc, row) => {
    acc[row.verdict] = (acc[row.verdict] || 0) + 1;
    return acc;
  }, {});

  return {
    examined: rows.length,
    entries: entries.length,
    summary,
    // The rows worth looking at first: a stored figure that matches neither unit, or a
    // product whose lots cannot be converted at all.
    drift: rows.filter((row) => row.verdict === 'neither' || row.verdict === 'ambiguous' || row.verdict === 'boxes'),
    rows,
  };
}

/**
 * Products at or below their reorder point, in pieces, by the same definition the reorder rule
 * uses: approved and market-released lots. The cache is deliberately not consulted — it lags,
 * it drifts, and until W16 it held boxes.
 */
async function lowStockProducts({ limit = 500 } = {}) {
  const { productStock } = require('./rules/reorder');
  const products = await Product.find({ minReorder: { $gt: 0 } })
    .select('name sku stockLevel minReorder category')
    .limit(Math.min(limit, 2000))
    .lean();
  const stock = await productStock(products.map((row) => row._id));
  return products
    .map((row) => ({ ...row, stockLevel: stock.get(String(row._id)) || 0 }))
    .filter((row) => row.stockLevel <= Number(row.minReorder || 0));
}

/**
 * The only way a writer moves the cache. `stockLevel` is pieces, and it is a cache: the lots
 * are the record. A delta that cannot be converted — a lot with no packing size — is not
 * applied at all, because a cache that cannot be computed must not be written.
 */
async function applyProductStockDelta({ productId, boxes, packing, session = null }) {
  const baseDelta = baseFromBoxes(boxes, packing);
  if (!baseDelta) {
    return { applied: false, baseDelta, conflict: false, reason: baseDelta === null ? 'unknown packing' : 'no change' };
  }
  const options = session ? { session } : {};
  if (baseDelta < 0) {
    const updated = await Product.findOneAndUpdate(
      { _id: productId, stockLevel: { $gte: -baseDelta } },
      { $inc: { stockLevel: baseDelta } },
      { returnDocument: 'after', ...options },
    );
    return { applied: Boolean(updated), baseDelta, conflict: !updated };
  }
  await Product.updateOne({ _id: productId }, { $inc: { stockLevel: baseDelta } }, options);
  return { applied: true, baseDelta, conflict: false };
}

/**
 * Sets `stockLevel` to the canonical figure — the sum of the lots in pieces — for every product
 * whose lots can all be converted. `apply` false reports what would change and writes nothing.
 */
async function repairStockLevels({ apply = false, productIds = null } = {}) {
  const filter = productIds && productIds.length ? { productId: { $in: productIds } } : {};
  const entries = await InventoryEntry.find(filter).select('productId qtyBoxes packing baseQty').limit(MAX_ENTRIES).lean();

  const totals = new Map();
  for (const entry of entries) {
    const key = String(entry.productId);
    const row = totals.get(key) || { pieces: 0, ambiguous: 0 };
    const base = baseQtyOf(entry);
    if (base === null) row.ambiguous += 1;
    else row.pieces += base;
    totals.set(key, row);
  }

  const changes = [];
  const skipped = [];
  for (const [productId, total] of totals) {
    if (total.ambiguous) { skipped.push({ productId, reason: 'lot with unknown packing' }); continue; }
    const product = await Product.findById(productId).select('stockLevel name').lean();
    if (!product) { skipped.push({ productId, reason: 'product not found' }); continue; }
    const next = Number(total.pieces.toFixed(4));
    if (Number(product.stockLevel || 0) === next) continue;
    changes.push({ productId, name: product.name, from: Number(product.stockLevel || 0), to: next });
  }

  if (apply && changes.length) {
    for (const change of changes) {
      await Product.updateOne({ _id: change.productId }, { $set: { stockLevel: change.to } });
    }
  }

  return { applied: Boolean(apply), changed: changes.length, changes, skipped };
}

module.exports = { stockLevelAudit, repairStockLevels, applyProductStockDelta, lowStockProducts, MAX_PRODUCTS };
