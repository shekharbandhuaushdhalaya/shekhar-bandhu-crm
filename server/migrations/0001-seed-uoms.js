/**
 * Seeds the units every firm starts with. Idempotent: re-running inserts nothing.
 * Firms can add their own units afterwards through the API; this only guarantees the base
 * set exists so a fresh database can post a purchase or a batch immediately.
 *
 * There is deliberately no "box" or "strip" here: a pack size is item-specific, so it
 * belongs on the item, not in a global unit table where 1 box would equal 1 piece.
 */

const UNITS = [
  { code: 'g', name: 'Gram', dimension: 'mass', factor: 1, decimals: 3 },
  { code: 'kg', name: 'Kilogram', dimension: 'mass', factor: 1000, decimals: 3 },
  { code: 'mg', name: 'Milligram', dimension: 'mass', factor: 0.001, decimals: 3 },
  { code: 'ml', name: 'Millilitre', dimension: 'volume', factor: 1, decimals: 3 },
  { code: 'l', name: 'Litre', dimension: 'volume', factor: 1000, decimals: 3 },
  { code: 'pc', name: 'Piece', dimension: 'count', factor: 1, decimals: 0 },
  { code: 'hr', name: 'Hour', dimension: 'time', factor: 1, decimals: 2 },
];

module.exports = {
  id: '0001-seed-uoms',
  description: 'Seed the base units of measure for every firm',
  UNITS,
  async up({ mongoose, log }) {
    const db = mongoose.connection.db;
    const firms = await db.collection('firms').find({}, { projection: { _id: 1 } }).toArray();
    const now = new Date();
    let inserted = 0;
    for (const firm of firms) {
      for (const unit of UNITS) {
        const result = await db.collection('uoms').updateOne(
          { firmId: firm._id, code: unit.code },
          {
            $setOnInsert: {
              ...unit,
              firmId: firm._id,
              isActive: true,
              createdAt: now,
              updatedAt: now,
            },
          },
          { upsert: true },
        );
        inserted += result.upsertedCount || 0;
      }
    }
    log(`seeded ${inserted} units across ${firms.length} firms`);
  },
};
