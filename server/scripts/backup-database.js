#!/usr/bin/env node
require('dotenv').config();
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { finalizeBackup } = require('../utils/backupIntegrity');

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error('MONGODB_URI is required');
if (process.env.NODE_ENV === 'production' && process.env.BACKUP_CONFIRM !== 'YES') {
  throw new Error('Production backup requires BACKUP_CONFIRM=YES');
}

const dir = path.resolve(process.env.BACKUP_DIR || './backups');
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const archive = path.join(dir, `shekhar-bandhu-${stamp}-${process.pid}.archive.gz`);
const temporaryArchive = `${archive}.partial`;

const child = spawn('mongodump', ['--uri', uri, '--archive=' + temporaryArchive, '--gzip'], { stdio: 'inherit' });
let handled = false;

function removeTemporaryArchive() {
  try {
    fs.unlinkSync(temporaryArchive);
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Could not remove incomplete backup:', error.message);
  }
}

child.on('error', err => {
  if (handled) return;
  handled = true;
  removeTemporaryArchive();
  console.error('mongodump could not be started:', err.message);
  process.exitCode = 1;
});

child.on('exit', async code => {
  if (handled) return;
  handled = true;

  if (code !== 0) {
    removeTemporaryArchive();
    process.exitCode = code || 1;
    return;
  }

  try {
    const backup = await finalizeBackup(temporaryArchive, archive);
    console.log(`Backup created: ${backup.archivePath}`);
    console.log(`SHA-256 checksum: ${backup.checksumPath}`);
    console.log(`Archive size: ${backup.sizeBytes} bytes`);
    console.log('Store the archive and checksum outside the application host and verify restoration regularly.');
  } catch (err) {
    removeTemporaryArchive();
    console.error('Backup finalization failed:', err.message);
    process.exitCode = 1;
  }
});
