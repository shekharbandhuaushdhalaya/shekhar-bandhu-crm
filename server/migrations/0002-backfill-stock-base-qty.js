/**
 * Fills baseQty on stock rows written before the field existed.
 *
 * A row whose packing size is zero but whose box quantity is not cannot be converted: it
 * is not guessed, it is parked in `migrationreview` so a person decides whether it is
 * pieces, boxes or a data error. Re-running is safe; only rows with a missing baseQty are
 * touched.
 */

const { baseFromBoxes } = require('../utils/boxQuantity');

const BATCH = 500;

async function backfillCollection({ collection, log, now, review }) {
  let scanned = 0;
  let filled = 0;
  let ambiguous = 0;
  const cursor = collection.find({ baseQty: { $exists: false } }).batchSize(BATCH);
  for await (const row of cursor) {
    scanned += 1;
    const boxes = Number(row.qtyBoxes ?? row.balanceBoxes ?? 0);
    const derived = baseFromBoxes(boxes, row.packing);
    if (derived === null) {
      ambiguous += 1;
      await review.updateOne(
        { collection: collection.collectionName, documentId: row._id },
        {
          $setOnInsert: {
            collection: collection.collectionName,
            documentId: row._id,
            firmId: row.firmId || null,
            reason: 'packing size is zero, so boxes cannot be converted to pieces',
            qtyBoxes: boxes,
            createdAt: now,
          },
        },
        { upsert: true },
      );
      continue;
    }
    const update = { baseQty: derived, entryUom: 'box', baseUom: 'pc' };
    if (row.balanceBoxes !== undefined) {
      update.balanceBaseQty = baseFromBoxes(row.balanceBoxes, row.packing) ?? 0;
    }
    await collection.updateOne({ _id: row._id }, { $set: update });
    filled += 1;
  }
  log(`${collection.collectionName}: scanned ${scanned}, filled ${filled}, parked ${ambiguous}`);
  return { scanned, filled, ambiguous };
}

module.exports = {
  id: '0002-backfill-stock-base-qty',
  description: 'Fill baseQty and balanceBaseQty on inventory entries and stock ledger rows',
  async up({ mongoose, log }) {
    const db = mongoose.connection.db;
    const now = new Date();
    const review = db.collection('migrationreview');
    // Resolve collection names through the models: pluralisation is not worth guessing.
    const entryCollection = db.collection(mongoose.model('InventoryEntry').collection.name);
    const ledgerCollection = db.collection(mongoose.model('StockLedger').collection.name);
    const entries = await backfillCollection({ collection: entryCollection, log, now, review });
    const ledger = await backfillCollection({ collection: ledgerCollection, log, now, review });
    return { entries, ledger };
  },
};
