#!/usr/bin/env node
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { executeBackup } = require('../utils/backupExecution');
const { prepareBackupDirectory } = require('../utils/backupDirectorySafety');

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error('MONGODB_URI is required');
if (process.env.NODE_ENV === 'production' && process.env.BACKUP_CONFIRM !== 'YES') {
  throw new Error('Production backup requires BACKUP_CONFIRM=YES');
}

const dir = path.resolve(process.env.BACKUP_DIR || './backups');
prepareBackupDirectory(dir);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const archive = path.join(dir, 'shekhar-bandhu-' + stamp + '-' + process.pid + '.archive.gz');
const temporaryArchive = archive + '.partial';

executeBackup({ uri, archive, temporaryArchive }).then(code => {
  process.exitCode = code;
}, error => {
  console.error('Backup operation failed:', error.message);
  process.exitCode = 1;
});
