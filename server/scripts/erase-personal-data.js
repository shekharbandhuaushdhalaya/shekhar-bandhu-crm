#!/usr/bin/env node
/**
 * Erases the identity from one record, keeping its financial history.
 *
 *   node scripts/erase-personal-data.js --entity customer --id <id>            # show the plan
 *   node scripts/erase-personal-data.js --entity customer --id <id> --apply    # do it
 *
 * Entities: customer, vendor, doctor, medicalRepresentative, contact, lead. In production --apply also
 * needs ALLOW_DESTRUCTIVE_DATA_SCRIPT=YES.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const { erasePersonalData, TARGETS } = require('../services/personalDataErasure');
const { requireApplyConsent } = require('./destructive-script-guard');

function argument(argv, name) {
  const index = argv.indexOf(name);
  return index === -1 ? null : argv[index + 1];
}

async function main(argv = process.argv.slice(2)) {
  const entity = argument(argv, '--entity');
  const id = argument(argv, '--id');
  const apply = argv.includes('--apply');

  if (!entity || !id) {
    console.error(`Usage: node scripts/erase-personal-data.js --entity <${Object.keys(TARGETS).join('|')}> --id <id> [--apply]`);
    return 2;
  }

  if (apply) {
    try {
      requireApplyConsent(process.env, 'Erasure of personal data');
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
    const result = await erasePersonalData(entity, id, { apply });
    console.log(`${result.applied ? 'Erased' : 'Would erase'} personal data from ${result.label} ${result.id}:`);
    console.log(`  cleared: ${result.fields.join(', ')}`);
    console.log(`  kept   : ${result.kept}`);
    if (!result.applied) console.log('\nNothing was changed. Run with --apply to erase.');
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
