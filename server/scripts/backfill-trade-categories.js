require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const mongoose = require('mongoose');
const Customer = require('../models/Customer');
const { tradeCategoryForPartySubType } = require('../utils/partyTaxonomy');

// Customer.tradeCategory is derived from partySubType, but documents written before that
// derivation existed carry the schema default and price as a distributor.
async function backfillTradeCategories({ dryRun = false } = {}) {
  const customers = await Customer.find({}).select('name company partySubType tradeCategory').lean();
  const changes = customers
    .map(customer => ({
      id: customer._id,
      label: customer.company || customer.name,
      from: customer.tradeCategory ?? '(unset)',
      to: tradeCategoryForPartySubType(customer.partySubType),
    }))
    .filter(change => change.from !== change.to);

  console.log(`[Backfill] ${customers.length} parties scanned, ${changes.length} need a trade category change.`);
  if (dryRun) {
    changes.forEach(change => console.log(`[Backfill] (dry run) ${change.label}: ${change.from} -> ${change.to}`));
    return changes;
  }

  for (const change of changes) {
    await Customer.collection.updateOne({ _id: change.id }, { $set: { tradeCategory: change.to } });
    console.log(`[Backfill] ${change.label}: ${change.from} -> ${change.to}`);
  }
  console.log(`[Backfill] Completed: ${changes.length} parties updated.`);
  return changes;
}

if (require.main === module) {
  const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/shekhar-bandhu-crm';
  const dryRun = process.argv.includes('--dry-run');
  mongoose.connect(MONGO_URI)
    .then(async () => {
      const { host, name } = mongoose.connection;
      console.log(`[Backfill] Connected to ${host}/${name}`);
      await backfillTradeCategories({ dryRun });
      await mongoose.disconnect();
      process.exit(0);
    })
    .catch(err => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}

module.exports = backfillTradeCategories;
