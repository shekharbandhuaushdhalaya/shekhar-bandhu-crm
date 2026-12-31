#!/usr/bin/env node
/**
 * Populates a development database with a firm worth looking at.
 *
 *   node scripts/seed-demo.js             # seed six months
 *   node scripts/seed-demo.js --months 12 # a year of invoices
 *   node scripts/seed-demo.js --force     # replace an existing demo dataset
 *   node scripts/seed-demo.js --reset     # remove what this script created
 *
 * Everything it writes is marked: product SKUs and invoice numbers start with DEMO-, the
 * chemists use @demo.example addresses and the batches start with DEMO-B. --reset removes
 * exactly those and nothing else.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const { seedDemo, resetDemo, MARKS } = require('../services/demoDataset');
const { requireApplyConsent } = require('./destructive-script-guard');

async function main(argv = process.argv.slice(2)) {
  const monthsIndex = argv.indexOf('--months');
  const months = monthsIndex === -1 ? 6 : Number(argv[monthsIndex + 1]);
  if (!Number.isInteger(months) || months < 1 || months > 36) {
    console.error('Refusing: --months must be a whole number between 1 and 36.');
    return 2;
  }

  const reset = argv.includes('--reset');
  if (reset) {
    try {
      requireApplyConsent(process.env, 'Removing the demo dataset');
    } catch (error) {
      console.error(`Refusing: ${error.message}`);
      return 2;
    }
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('Refusing: MONGODB_URI is required.');
    return 2;
  }

  await mongoose.connect(uri);
  try {
    if (reset) {
      const removed = await resetDemo();
      const total = Object.values(removed).reduce((sum, count) => sum + count, 0);
      console.log(`Removed ${total} demo document(s):`);
      for (const [name, count] of Object.entries(removed)) console.log(`  ${name.padEnd(18)} ${count}`);
      return 0;
    }

    const summary = await seedDemo({ months, force: argv.includes('--force'), log: line => console.log(`  ${line}`) });
    if (summary.skipped) {
      console.log(`Nothing to do: ${summary.reason}`);
      console.log('Run with --force to replace it, or --reset to remove it.');
      return 0;
    }

    console.log('\nSeeded:');
    console.log(`  products          ${summary.products} (SKU ${MARKS.skuPrefix}001 onwards)`);
    console.log(`  batches           ${summary.batches} (${MARKS.batchPrefix}001 onwards)`);
    console.log(`  customers         ${summary.customers} (@${MARKS.emailDomain})`);
    console.log(`  vendors           ${summary.vendors} (@${MARKS.emailDomain})`);
    console.log(`  raw materials     ${summary.rawMaterials} (SKU ${MARKS.materialPrefix}001 onwards)`);
    console.log(`  invoices          ${summary.invoices} over ${summary.months} months, ₹${summary.invoicedTotal.toLocaleString('en-IN')}`);
    console.log(`  receipts          ${summary.payments}`);
    console.log('\nOpen the dashboard: three of every five invoices are paid, one part-paid, one open.');
    return 0;
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main()
    .then(code => { process.exitCode = code; })
    .catch(error => {
      console.error(error && error.message ? error.message : error);
      process.exitCode = 1;
    });
}

module.exports = { main };
