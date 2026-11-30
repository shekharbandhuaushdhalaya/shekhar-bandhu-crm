const { spawn } = require('child_process');
const { verifyBackupIntegrity } = require('./backupIntegrity');

async function executeRestore({
  uri,
  archive,
  database,
  spawnProcess = spawn,
  verifyIntegrity = verifyBackupIntegrity,
  logger = console,
}) {
  try {
    await verifyIntegrity(archive);
  } catch (error) {
    logger.error('Backup integrity verification failed:', error.message);
    return 1;
  }

  logger.error('Backup SHA-256 checksum verified.');
  logger.error('WARNING: This operation replaces collections in database "' + database + '" on the configured MongoDB cluster.');

  return new Promise(resolve => {
    let settled = false;
    const finish = code => {
      if (settled) return;
      settled = true;
      resolve(code === 0 ? 0 : (code || 1));
    };

    let child;
    try {
      child = spawnProcess('mongorestore', ['--uri', uri, '--archive=' + archive, '--gzip', '--drop'], { stdio: 'inherit' });
    } catch (error) {
      logger.error('mongorestore could not be started:', error.message);
      finish(1);
      return;
    }

    child.on('error', error => {
      logger.error('mongorestore could not be started:', error.message);
      finish(1);
    });
    child.on('exit', code => finish(code));
  });
}

module.exports = { executeRestore };
