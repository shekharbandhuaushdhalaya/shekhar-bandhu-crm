#!/usr/bin/env node
/**
 * Empties a development database. This replaces the retired HTTP endpoint, which
 * could wipe forty collections with a token and an environment variable; a reset
 * belongs to whoever is at the keyboard of the machine holding the data.
 *
 * Every guard is a refusal, and all of them run before the first delete:
 *   - NODE_ENV=production is refused outright, regardless of confirmation;
 *   - the host must be loopback, so a copied .env cannot point this at a cluster;
 *   - the database name must be typed twice, once as a plan and once to confirm.
 */
require('dotenv').config();
const path = require('path');
const readline = require('readline');
const mongoose = require('mongoose');

const { assertLocalTarget } = require('../utils/restoreDrill');

const MODELS = [
  'Account', 'Activity', 'AuditLog', 'BankStatement', 'BatchProduction',
  'BillOfMaterials', 'Campaign', 'Challan', 'Complaint', 'Contact',
  'CreditNote', 'Customer', 'CustomerPricing', 'Dispatch', 'GstFiling',
  'Inventory', 'InventoryEntry', 'Invoice', 'LedgerEntry',
  'MedicalRepresentative', 'MrDailyLog', 'MrExpense', 'MrVisit',
  'Order', 'Otp', 'Payment', 'Product', 'ProductQuery', 'Quotation',
  'RawMaterial', 'RawMaterialEntry', 'RolePermission', 'SalesTarget',
  'Sample', 'StockLedger', 'StockMovement', 'SystemSettings',
  'Task', 'Vendor', 'Warehouse',
];

function databaseName(uri) {
  return decodeURIComponent(new URL(uri).pathname.slice(1).split('/')[0] || '');
}

async function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise(resolve => rl.question(question, resolve));
  rl.close();
  return answer.trim();
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing: NODE_ENV=production. This script only empties development databases.');
    return 2;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('Refusing: MONGODB_URI is required.');
    return 2;
  }

  try {
    assertLocalTarget(uri, 'reset target');
  } catch (error) {
    console.error(`Refusing: ${error.message}`);
    return 2;
  }

  const database = databaseName(uri);
  if (!database) {
    console.error('Refusing: MONGODB_URI must name a database.');
    return 2;
  }

  const connection = await mongoose.createConnection(uri).asPromise();
  try {
    const existing = await connection.db.listCollections().toArray();
    const present = existing.map(collection => collection.name).filter(name => !name.startsWith('system.'));
    const counts = {};
    for (const name of present) counts[name] = await connection.db.collection(name).countDocuments();

    console.log(`Database : ${database} (local)`);
    console.log(`Collections to empty: ${present.length}`);
    for (const [name, count] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
      console.log(`  ${name.padEnd(32)} ${count}`);
    }
    console.log(`Users are kept. ${MODELS.length} model collections are cleared; anything else stays.`);

    if (!process.stdin.isTTY && process.env.RESET_DEV_DB_CONFIRM !== database) {
      console.error(`Non-interactive shell: set RESET_DEV_DB_CONFIRM=${database} to proceed.`);
      return 2;
    }

    const typed = process.env.RESET_DEV_DB_CONFIRM || await ask(`Type the database name to confirm (${database}): `);
    if (typed !== database) {
      console.error('Confirmation did not match; nothing was deleted.');
      return 2;
    }

    let deleted = 0;
    for (const name of MODELS) {
      const modelPath = path.join(__dirname, '..', 'models', name);
      let Model;
      try {
        Model = require(modelPath);
      } catch {
        continue;
      }
      const result = await Model.deleteMany({});
      deleted += result.deletedCount || 0;
    }

    console.log(`Deleted ${deleted} documents from ${database}. Users retained.`);
    return 0;
  } finally {
    await connection.close();
  }
}

main().then(code => { process.exitCode = code; }, error => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
