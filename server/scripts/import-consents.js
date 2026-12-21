#!/usr/bin/env node
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Firm = require('../models/Firm');
const { parseCsv, importConsents } = require('../services/consentImportService');
const { runWithTenant } = require('../utils/tenantContext');

/**
 * Bring the consent the firm already holds evidence of into the gate.
 *
 * Dry run unless --commit is given. The summary is the point of the dry run: it counts what
 * would be granted, what would be withdrawn, and every row that would be skipped, with the
 * reason, so the operator can fix the spreadsheet rather than the database.
 *
 *   node scripts/import-consents.js --file consent.csv --firm <firmId>
 *   node scripts/import-consents.js --file consent.csv --firm <firmId> --commit
 *
 * Columns: partyType,partyId,channel,status,wordingVersion,evidence
 *   partyType       Doctor | Customer
 *   partyId         the Mongo id of the doctor or customer record
 *   channel         whatsapp | sms | email
 *   status          granted | withdrawn   (anything else is skipped, with the reason)
 *   wordingVersion  the wording the person agreed to; required for a grant
 *   evidence        a form id, register page or date; required for a grant
 */

const USAGE = `Usage: node scripts/import-consents.js --file <csv> --firm <firmId> [--commit|--apply] [--source <label>] [--strict]

  --file    CSV with the header partyType,partyId,channel,status,wordingVersion,evidence
  --firm    the firm to write into; required, because consent is per firm
  --commit  write the decisions. Without it the script only counts them.
  --apply   the same as --commit, for the operator who reads the route's wording first.
  --source  a label that lands on every record, so an imported grant can be told apart
  --strict  exit 1 when any row was skipped`;

function parseArgs(argv) {
  const options = { commit: false, strict: false, source: 'import', file: null, firm: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--commit' || arg === '--apply') options.commit = true;
    else if (arg === '--strict') options.strict = true;
    else if (arg === '--file') options.file = argv[++i];
    else if (arg === '--firm') options.firm = argv[++i];
    else if (arg === '--source') options.source = argv[++i];
    else if (arg === '--help' || arg === '-h') { console.log(USAGE); process.exit(0); }
    else throw new Error(`unknown argument ${arg}`);
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!options.file || !options.firm) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }

  const file = path.resolve(process.cwd(), options.file);
  const rows = parseCsv(fs.readFileSync(file, 'utf8'));
  if (!rows.length) {
    console.error('The file has no rows.');
    process.exitCode = 2;
    return;
  }

  const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/shekhar-bandhu-crm';
  await mongoose.connect(MONGO_URI);

  const firm = await Firm.findById(options.firm).lean();
  if (!firm) {
    console.error(`No firm with id ${options.firm}. Nothing was written.`);
    process.exitCode = 2;
    await mongoose.disconnect();
    return;
  }

  const summary = await runWithTenant(
    { firmId: firm._id, userId: null },
    () => importConsents(rows, { dryRun: !options.commit, source: options.source })
  );

  console.log(`${summary.dryRun ? 'DRY RUN' : 'COMMITTED'} — ${firm.name || firm._id}`);
  console.log(`  read ${summary.read}, granted ${summary.granted}, withdrawn ${summary.withdrawn}, unchanged ${summary.unchanged}, skipped ${summary.skipped.length}`);
  for (const skip of summary.skipped) {
    console.log(`  line ${skip.line} ${skip.partyId || '(no party)'}: ${skip.reason}`);
  }
  if (summary.dryRun) console.log('Nothing was written. Re-run with --commit to apply.');

  await mongoose.disconnect();
  if (options.strict && summary.skipped.length) process.exitCode = 1;
}

main().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});
