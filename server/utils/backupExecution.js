const { spawn } = require('child_process');
const fs = require('fs');
const { finalizeBackup } = require('./backupIntegrity');

async function removeTemporaryArchive(filePath, logger) {
  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      logger.error('Could not remove incomplete backup:', error.message);
    }
  }
}

function executeBackup({
  uri,
  archive,
  temporaryArchive,
  spawnProcess = spawn,
  finalize = finalizeBackup,
  logger = console,
}) {
  return new Promise(resolve => {
    let handling = false;

    const cleanupAndFinish = async (code, message, error) => {
      if (handling) return;
      handling = true;
      if (message) logger.error(message, error ? error.message : '');
      await removeTemporaryArchive(temporaryArchive, logger);
      resolve(code === 0 ? 0 : (code || 1));
    };

    let child;
    try {
      child = spawnProcess('mongodump', ['--uri', uri, '--archive=' + temporaryArchive, '--gzip'], {
        stdio: 'inherit',
      });
    } catch (error) {
      cleanupAndFinish(1, 'mongodump could not be started:', error);
      return;
    }

    child.on('error', error => {
      cleanupAndFinish(1, 'mongodump could not be started:', error);
    });

    child.on('close', async (code, signal) => {
      if (handling) return;
      handling = true;

      if (code !== 0) {
        if (signal) logger.error('mongodump was interrupted by signal:', signal);
        else logger.error('mongodump exited with status:', String(code));
        await removeTemporaryArchive(temporaryArchive, logger);
        resolve(code === 0 ? 0 : (code || 1));
        return;
      }

      try {
        const backup = await finalize(temporaryArchive, archive);
        logger.log('Backup created:', backup.archivePath);
        logger.log('SHA-256 checksum:', backup.checksumPath);
        logger.log('Archive size:', backup.sizeBytes, 'bytes');
        logger.log('Store the archive and checksum outside the application host and verify restoration regularly.');
        resolve(0);
      } catch (error) {
        logger.error('Backup finalization failed:', error.message);
        await removeTemporaryArchive(temporaryArchive, logger);
        resolve(1);
      }
    });
  });
}

module.exports = { executeBackup };
