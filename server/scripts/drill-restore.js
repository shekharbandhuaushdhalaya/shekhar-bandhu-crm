#!/usr/bin/env node
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { spawn } = require('child_process');
const mongoose = require('mongoose');

const {
  scratchUri, pickLatestArchive, compareCounts, formatLogRow,
} = require('../utils/restoreDrill');
const { executeRestore } = require('../utils/restoreExecution');

const RTO_MINUTES = 120;

function usage() {
  console.error('Usage: npm run drill:restore -- [archive] [--expected counts.json] [--tolerance 0.02]');
  console.error('');
  console.error('Restores a backup into a local scratch database, verifies indexes and counts,');
  console.error('and prints the row to paste into docs/RESTORE_DRILL.md. Never touches a');
  console.error('non-local host, and never runs against the database named by MONGODB_URI.');
}

function parseArgs(argv) {
  const options = { tolerance: 0.02 };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--expected') options.expected = argv[++i];
    else if (argv[i] === '--tolerance') options.tolerance = Number(argv[++i]);
    else if (argv[i] === '--help' || argv[i] === '-h') options.help = true;
    else options.archive = argv[i];
  }
  return options;
}

async function confirm(database) {
  if (process.env.DRILL_CONFIRM === database) return true;
  if (!process.stdin.isTTY) {
    console.error(`Non-interactive shell: set DRILL_CONFIRM=${database} to proceed.`);
    return false;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise(resolve => rl.question(`Type the scratch database name to confirm (${database}): `, resolve));
  rl.close();
  return answer.trim() === database;
}

function runNode(script, env) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [script], { env, stdio: 'inherit' });
    child.on('error', () => resolve(1));
    child.on('exit', code => resolve(code ?? 1));
  });
}

async function countCollections(uri) {
  const connection = await mongoose.createConnection(uri).asPromise();
  try {
    const collections = await connection.db.listCollections().toArray();
    const counts = {};
    for (const { name } of collections) {
      if (name.startsWith('system.')) continue;
      counts[name] = await connection.db.collection(name).countDocuments();
    }
    return counts;
  } finally {
    await connection.close();
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) { usage(); return 0; }

  const baseUri = process.env.DRILL_MONGODB_URI || 'mongodb://127.0.0.1:27017';
  let target;
  try {
    target = scratchUri(baseUri);
  } catch (error) {
    console.error(`Refusing: ${error.message}`);
    return 2;
  }

  let archive;
  try {
    archive = options.archive || pickLatestArchive(path.resolve(process.env.BACKUP_DIR || './backups'));
  } catch (error) {
    console.error(`Refusing: ${error.message}`);
    return 2;
  }
  if (!fs.existsSync(archive)) {
    console.error(`Refusing: archive not found: ${archive}`);
    return 2;
  }

  console.log(`Drill target : ${target.uri}`);
  console.log(`Archive      : ${archive}`);
  console.log('This restores into a throwaway database on this machine. Nothing is served from it.');

  if (!(await confirm(target.database))) {
    console.error('Confirmation did not match; nothing was restored.');
    return 2;
  }

  const startedAt = Date.now();

  console.log('\n1/3 Restoring (integrity is verified before the restore starts)…');
  const restoreCode = await executeRestore({ uri: target.uri, archive, database: target.database });
  if (restoreCode !== 0) {
    console.error(`Restore failed with exit code ${restoreCode}.`);
    return 1;
  }

  console.log('\n2/3 Verifying indexes against the restored database…');
  const indexCode = await runNode(path.join(__dirname, 'verify-indexes.js'), {
    ...process.env,
    MONGODB_URI: target.uri,
  });

  console.log('\n3/3 Counting documents…');
  const counts = await countCollections(target.uri);
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 10);
  console.log(`Collections: ${Object.keys(counts).length}, documents: ${total}`);
  for (const [name, count] of top) console.log(`  ${name.padEnd(32)} ${count}`);

  let countsOk = true;
  if (options.expected) {
    const expected = JSON.parse(fs.readFileSync(options.expected, 'utf8'));
    const comparison = compareCounts(counts, expected, options.tolerance);
    countsOk = comparison.ok;
    if (!countsOk) {
      console.error('\nRecord-count comparison FAILED:');
      for (const miss of comparison.mismatches) {
        console.error(`  ${miss.collection}: expected ${miss.expected}, got ${miss.actual} (${miss.reason})`);
      }
    } else {
      console.log(`\nRecord counts match the expected export within ${(options.tolerance * 100).toFixed(0)}%.`);
    }
  } else {
    console.log('\nNo --expected counts file: counts printed for the log only, not compared.');
  }

  const durationMs = Date.now() - startedAt;
  const rtoMet = durationMs <= RTO_MINUTES * 60_000;
  const note = [
    indexCode === 0 ? 'indexes ok' : `indexes FAILED (${indexCode})`,
    options.expected ? (countsOk ? 'counts ok' : 'counts FAILED') : 'counts not compared',
    `drop ${target.database} when done`,
  ].join('; ');

  console.log('\nPaste this row into docs/RESTORE_DRILL.md:');
  console.log(formatLogRow({
    date: new Date().toISOString().slice(0, 10),
    archive,
    durationMs,
    rtoMet,
    note,
  }));

  const ok = indexCode === 0 && countsOk;
  if (!ok) console.error('\nDrill did not pass. The log row above records why.');
  return ok ? 0 : 1;
}

main().then(code => {
  process.exitCode = code;
  mongoose.disconnect().catch(() => {});
}, error => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
