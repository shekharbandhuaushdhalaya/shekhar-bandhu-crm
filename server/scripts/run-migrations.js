#!/usr/bin/env node
/**
 * One runner for schema and data migrations.
 *
 * Before this, every migration was a one-off script with its own env flags, its own idea
 * of confirmation and no record of having run. The runner gives them a single contract:
 *
 *   migrations/0007-add-uom.js  ->  module.exports = { id, description, up, down? }
 *
 * Applied ids are recorded in the `migrations` collection with a checksum of the file, so
 * editing a migration that already ran is refused rather than silently skipped.
 *
 *   node scripts/run-migrations.js --list
 *   node scripts/run-migrations.js --dry-run
 *   node scripts/run-migrations.js --apply
 *   node scripts/run-migrations.js --apply --to 0007-add-uom
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');
const COLLECTION = 'migrations';
const LOCK_ID = 'runner';
const LOCK_STALE_MS = 15 * 60 * 1000;

function checksumOf(source) {
  return crypto.createHash('sha1').update(source).digest('hex').slice(0, 16);
}

function loadMigrations(dir = MIGRATIONS_DIR) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.js'))
    .sort()
    .map((file) => {
      const full = path.join(dir, file);
      const source = fs.readFileSync(full, 'utf8');
      const mod = require(full);
      const id = mod.id || path.basename(file, '.js');
      if (!id) throw new Error(`${file} has no id`);
      if (typeof mod.up !== 'function') throw new Error(`${file} has no up() function`);
      return {
        id,
        file,
        description: mod.description || '',
        up: mod.up,
        down: mod.down,
        checksum: checksumOf(source),
      };
    });
}

/**
 * Returns what to run, what is already applied and what has drifted. Drift is a migration
 * whose file changed after it ran: refusing it is the only way to keep the record honest.
 */
function plan(migrations, appliedRecords = [], toId = null) {
  const appliedById = new Map(appliedRecords.map((record) => [record.id, record]));
  const pending = [];
  const drift = [];
  for (const migration of migrations) {
    const applied = appliedById.get(migration.id);
    if (applied) {
      if (applied.checksum && applied.checksum !== migration.checksum) drift.push(migration);
      continue;
    }
    pending.push(migration);
    if (toId && migration.id === toId) break;
  }
  return { pending, drift };
}

async function acquireLock(collection) {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - LOCK_STALE_MS);
  try {
    await collection.insertOne({ _id: LOCK_ID, lockedAt: now });
    return true;
  } catch (error) {
    if (error.code !== 11000) throw error;
    const released = await collection.updateOne(
      { _id: LOCK_ID, lockedAt: { $lt: staleBefore } },
      { $set: { lockedAt: now } },
    );
    return released.modifiedCount === 1;
  }
}

async function releaseLock(collection) {
  await collection.deleteOne({ _id: LOCK_ID });
}

async function run({ apply = false, toId = null, dir = MIGRATIONS_DIR, log = console.log } = {}) {
  const migrations = loadMigrations(dir);
  const mongoose = require('mongoose');
  const collection = mongoose.connection.db.collection(COLLECTION);
  const appliedRecords = await collection.find({}).toArray();
  const { pending, drift } = plan(migrations, appliedRecords, toId);

  if (drift.length) {
    throw new Error(`migration files changed after they ran: ${drift.map((m) => m.id).join(', ')}`);
  }
  log(`${migrations.length} migrations, ${pending.length} pending`);
  if (!apply) {
    for (const migration of pending) log(`  would apply ${migration.id} ${migration.description}`);
    return { applied: [], pending: pending.map((m) => m.id) };
  }

  if (!(await acquireLock(collection))) throw new Error('another migration run holds the lock');
  const applied = [];
  try {
    for (const migration of pending) {
      const startedAt = Date.now();
      log(`applying ${migration.id} ${migration.description}`);
      await migration.up({ mongoose, log });
      await collection.insertOne({
        _id: migration.id,
        checksum: migration.checksum,
        description: migration.description,
        appliedAt: new Date(),
        durationMs: Date.now() - startedAt,
      });
      applied.push(migration.id);
    }
  } finally {
    await releaseLock(collection);
  }
  return { applied, pending: [] };
}

async function main(argv = process.argv.slice(2)) {
  require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
  const flags = new Set(argv);
  const toIndex = argv.indexOf('--to');
  const toId = toIndex >= 0 ? argv[toIndex + 1] : null;
  const mongoose = require('mongoose');

  if (flags.has('--list')) {
    for (const migration of loadMigrations()) console.log(`${migration.id}  ${migration.description}`);
    return;
  }

  const uri = String(process.env.MONGODB_URI || '').trim();
  if (!uri) throw new Error('MONGODB_URI is required');
  await mongoose.connect(uri);
  try {
    await run({ apply: flags.has('--apply'), toId });
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { loadMigrations, plan, checksumOf, run, MIGRATIONS_DIR };
