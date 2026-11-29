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
    const checksumLine = `${checksum}  ${path.basename(archivePath)}\\n`;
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

module.exports = { calculateSha256, finalizeBackup };
