#!/usr/bin/env node
require('dotenv').config();
const fs = require('fs');

const uri = process.env.MONGODB_URI;
const archive = process.argv[2];
if (!uri) throw new Error('MONGODB_URI is required');
if (!archive) throw new Error('Usage: node scripts/restore-database.js /path/to/archive.gz');
if (!fs.existsSync(archive)) throw new Error('Backup archive not found: ' + archive);
const { validateRestoreTarget } = require('../utils/restoreSafety');
const { executeRestore } = require('../utils/restoreExecution');
const target = validateRestoreTarget(uri, process.env);

executeRestore({ uri, archive, database: target.database }).then(code => {
  process.exitCode = code;
}, error => {
  console.error('Restore operation failed:', error.message);
  process.exitCode = 1;
});
