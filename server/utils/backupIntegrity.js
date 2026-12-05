const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function calculateSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);

    stream.on('data', chunk => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

async function unlinkQuietly(filePath) {
  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function finalizeBackup(temporaryArchivePath, archivePath) {
  const checksumPath = `${archivePath}.sha256`;
  const temporaryChecksumPath = `${checksumPath}.${process.pid}.partial`;
  let archivePublished = false;

  try {
    const stats = await fs.promises.stat(temporaryArchivePath);
    if (!stats.isFile() || stats.size === 0) {
      throw new Error('mongodump produced an empty or invalid backup archive');
    }

    await fs.promises.chmod(temporaryArchivePath, 0o600);
    const checksum = await calculateSha256(temporaryArchivePath);
    const checksumLine = `${checksum}  ${path.basename(archivePath)}\n`;
    await fs.promises.writeFile(temporaryChecksumPath, checksumLine, {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600,
    });
    await fs.promises.chmod(temporaryChecksumPath, 0o600);

    await fs.promises.rename(temporaryArchivePath, archivePath);
    archivePublished = true;
    await fs.promises.rename(temporaryChecksumPath, checksumPath);

    return { archivePath, checksumPath, checksum, sizeBytes: stats.size };
  } catch (error) {
    await Promise.all([
      unlinkQuietly(temporaryArchivePath),
      unlinkQuietly(temporaryChecksumPath),
      ...(archivePublished ? [unlinkQuietly(archivePath)] : []),
    ]);
    throw error;
  }
}



async function verifyBackupIntegrity(archivePath) {
  const checksumPath = archivePath + '.sha256';
  let archiveStats;

  try {
    archiveStats = await fs.promises.stat(archivePath);
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error('Backup archive not found', { cause: error });
    }
    throw error;
  }

  if (!archiveStats.isFile() || archiveStats.size === 0) {
    throw new Error('Backup archive is empty or invalid');
  }

  let checksumContents;
  try {
    checksumContents = await fs.promises.readFile(checksumPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(
        'Backup checksum sidecar not found; refusing restore',
        { cause: error }
      );
    }
    throw error;
  }

  const checksumMatch = checksumContents.match(/^([a-f0-9]{64}) {2}([^\r\n]+)\r?\n?$/i);
  if (!checksumMatch) {
    throw new Error('Backup checksum sidecar has an invalid format');
  }
  if (checksumMatch[2] !== path.basename(archivePath)) {
    throw new Error('Backup checksum sidecar does not identify the selected archive');
  }

  const actualChecksum = await calculateSha256(archivePath);
  if (actualChecksum !== checksumMatch[1].toLowerCase()) {
    throw new Error('Backup archive SHA-256 checksum does not match its sidecar');
  }

  return { archivePath, checksumPath, checksum: actualChecksum };
}

module.exports = { calculateSha256, finalizeBackup, verifyBackupIntegrity };
