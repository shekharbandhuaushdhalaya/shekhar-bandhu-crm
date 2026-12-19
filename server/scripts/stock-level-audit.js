#!/usr/bin/env node
// Which unit is Product.stockLevel in, per product? Prints the evidence and, with --apply,
// rewrites the cache from the lots in pieces.
//
//   node scripts/stock-level-audit.js            report
//   node scripts/stock-level-audit.js --apply    repair
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const { stockLevelAudit, repairStockLevels } = require('../services/productStockService');

async function main() {
  const apply = process.argv.includes('--apply');
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGO_URI is not set');
  await mongoose.connect(uri);

  const audit = await stockLevelAudit();
  console.log(`examined ${audit.examined} products across ${audit.entries} lots`);
  for (const [verdict, count] of Object.entries(audit.summary)) console.log(`  ${verdict.padEnd(10)} ${count}`);

  if (audit.drift.length) {
    console.log('\nrows worth a look:');
    for (const row of audit.drift.slice(0, 40)) {
      console.log(`  ${row.sku || String(row.productId).slice(-6)}  stored ${row.stored}  lots ${row.lotBoxes} boxes / ${row.lotPieces} pieces  -> ${row.verdict}`);
    }
    if (audit.drift.length > 40) console.log(`  ... ${audit.drift.length - 40} more`);
  }

  const repair = await repairStockLevels({ apply });
  console.log(`\n${apply ? 'repaired' : 'would repair'} ${repair.changed} product(s)`);
  for (const change of repair.changes.slice(0, 20)) console.log(`  ${change.name}: ${change.from} -> ${change.to}`);
  if (repair.skipped.length) {
    console.log(`skipped ${repair.skipped.length} product(s) that need a person:`);
    for (const skip of repair.skipped.slice(0, 20)) console.log(`  ${skip.productId}: ${skip.reason}`);
  }

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
