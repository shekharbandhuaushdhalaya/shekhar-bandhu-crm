#!/usr/bin/env node
require('dotenv').config();
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const uri = process.env.MONGODB_URI;
const archive = process.argv[2];
if (!uri) throw new Error('MONGODB_URI is required');
if (!archive) throw new Error('Usage: node scripts/restore-database.js /path/to/archive.gz');
if (!fs.existsSync(archive)) throw new Error('Backup archive not found: ' + archive);
const { validateRestoreTarget } = require('../utils/restoreSafety');
const { verifyBackupIntegrity } = require('../utils/backupIntegrity');
const target = validateRestoreTarget(uri, process.env);

async function runRestore() {
  await verifyBackupIntegrity(archive);
  console.error('Backup SHA-256 checksum verified.');
  console.error('WARNING: This operation replaces collections in database "' + target.database + '" on the configured MongoDB cluster.');

  const child = spawn('mongorestore', ['--uri', uri, '--archive=' + archive, '--gzip', '--drop'], { stdio: 'inherit' });
  child.on('error', err => {
    console.error('mongorestore could not be started:', err.message);
    process.exitCode = 1;
  });
  child.on('exit', code => {
    process.exitCode = code === 0 ? 0 : (code || 1);
  });
}

runRestore().catch(err => {
  console.error('Backup integrity verification failed:', err.message);
  process.exitCode = 1;
});
