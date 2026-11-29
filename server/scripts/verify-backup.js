#!/usr/bin/env node
require('dotenv').config();
const { verifyBackupIntegrity } = require('../utils/backupIntegrity');

const archive = process.argv[2];
if (!archive) {
  console.error('Usage: npm run verify:backup -- /path/to/archive.gz');
  process.exitCode = 2;
} else {
  verifyBackupIntegrity(archive).then(result => {
    console.log('Backup integrity verified.');
    console.log('Archive:', result.archivePath);
    console.log('SHA-256:', result.checksum);
  }).catch(error => {
    console.error('Backup integrity verification failed:', error.message);
    process.exitCode = 1;
  });
}
