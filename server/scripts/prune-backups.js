#!/usr/bin/env node
require('dotenv').config();
const path = require('path');
const { prepareBackupDirectory } = require('../utils/backupDirectorySafety');
const { pruneBackups } = require('../utils/backupRetention');

async function main(env = process.env) {
  if (env.NODE_ENV === 'production' && env.BACKUP_PRUNE_CONFIRM !== 'YES') {
    throw new Error('Production backup pruning requires BACKUP_PRUNE_CONFIRM=YES');
  }
  const directory = path.resolve(env.BACKUP_DIR || './backups');
  prepareBackupDirectory(directory);
  const rawRetention = env.BACKUP_RETENTION_COUNT || '30';
  const retainCount = Number(rawRetention);
  const result = await pruneBackups({ directory, retainCount });
  console.log('Verified backup retention completed.');
  console.log('Verified archives:', result.verifiedArchives);
  console.log('Retained archives:', result.retained);
  console.log('Removed archives:', result.removed.length);
  result.removed.forEach(name => console.log('Removed:', name));
  return result;
}

if (require.main === module) {
  main().catch(error => {
    console.error('Backup retention failed:', error.message);
    process.exitCode = 1;
  });
}

module.exports = { main };
