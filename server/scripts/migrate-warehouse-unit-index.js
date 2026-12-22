/**
 * One-time migration helper.
 * Replaces the warehouse uniqueness index that was declared sparse. Sparse was translated
 * into `manufacturingUnitId exists`, and every warehouse carries a null unit, so the index
 * treated all unmapped warehouses of a firm as duplicates and allowed only one.
 * The replacement indexes mapped manufacturing rows only. Safe to re-run.
 */
const mongoose = require('mongoose');
require('dotenv').config();

(async () => {
  await mongoose.connect(process.env.MONGODB_URI || process.env.DATABASE_URL);
  const collection = mongoose.connection.collection('warehouses');

  const legacy = (await collection.indexes())
    .filter(index => Object.keys(index.key).length === 2 && index.key.manufacturingUnitId === 1 && index.unique);
  for (const index of legacy) {
    await collection.dropIndex(index.name);
    console.log(`Dropped ${index.name}.`);
  }

  await collection.createIndex(
    { firmId: 1, manufacturingUnitId: 1 },
    {
      unique: true,
      name: 'firmId_1_manufacturingUnitId_1',
      partialFilterExpression: {
        $and: [
          { firmId: { $type: 'objectId' } },
          { type: 'manufacturing' },
          { manufacturingUnitId: { $type: 'objectId' } },
        ],
      },
    }
  );
  console.log('Created the mapped-production-house index.');
  await mongoose.disconnect();
})().catch(err => { console.error(err); process.exit(1); });
