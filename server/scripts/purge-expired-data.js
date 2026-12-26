#!/usr/bin/env node
/**
 * Applies the retention policy in services/retentionPolicy.js.
 *
 *   node scripts/purge-expired-data.js            # report only, changes nothing
 *   node scripts/purge-expired-data.js --apply    # delete or anonymise past the window
 *   node scripts/purge-expired-data.js --policy   # print the policy the job follows
 *
 * Deletion needs a name, not a flag: --apply. In production it also needs
 * ALLOW_DESTRUCTIVE_DATA_SCRIPT=YES, so a scheduled job on a copied deployment cannot start
 * deleting until someone says it may.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const { purge, policyTable } = require('../services/retentionPolicy');
const { requireApplyConsent } = require('./destructive-script-guard');

function printPolicy() {
  console.log('Collection            Action      Window  Holds');
  for (const rule of policyTable()) {
    console.log(
      `${rule.collection.padEnd(21)} ${rule.action.padEnd(11)} ${String(rule.days + 'd').padEnd(7)} ${rule.holds}`
    );
  }
  console.log('\nFinancial records (invoices, payments, credit notes, ledger entries) are kept for');
  console.log('their statutory period and are never purged by this job.');
}

async function main(argv = process.argv.slice(2)) {
  if (argv.includes('--policy')) {
    printPolicy();
    return 0;
  }

  const apply = argv.includes('--apply');
  if (apply) {
    try {
      requireApplyConsent(process.env, 'The retention purge');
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
    const results = await purge({ apply });
    const verb = apply ? 'changed' : 'would change';
    console.log(`Retention purge${apply ? '' : ' (dry run)'}`);
    for (const row of results) {
      console.log(
        `  ${row.collection.padEnd(21)} ${row.action.padEnd(10)} window ${String(row.windowDays + 'd').padEnd(6)}` +
          ` matched ${String(row.matched).padStart(6)}  ${verb} ${row.changed}`
      );
    }
    if (!apply) console.log('\nNothing was changed. Run with --apply to act on these rows.');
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
