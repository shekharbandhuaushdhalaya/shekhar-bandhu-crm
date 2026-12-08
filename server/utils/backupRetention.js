const fs = require('fs');
const path = require('path');
const { verifyBackupIntegrity } = require('./backupIntegrity');

const BACKUP_NAME = /^shekhar-bandhu-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z-\d+\.archive\.gz$/;

async function pruneBackups({ directory, retainCount = 30, verify = verifyBackupIntegrity, fsImpl = fs }) {
  if (!directory) throw new Error('A backup directory is required');
  if (!Number.isInteger(retainCount) || retainCount < 1 || retainCount > 3650) {
    throw new Error('Backup retention count must be an integer between 1 and 3650');
  }

  const directoryStats = await fsImpl.promises.lstat(directory);
  if (directoryStats.isSymbolicLink() || !directoryStats.isDirectory()) {
    throw new Error('BACKUP_DIR must be a real directory, not a symbolic link or file');
  }

  const entries = await fsImpl.promises.readdir(directory, { withFileTypes: true });
  const candidates = [];
  for (const entry of entries) {
    if (!entry.isFile() || !BACKUP_NAME.test(entry.name)) continue;
    const archivePath = path.join(directory, entry.name);
    try {
      const stats = await fsImpl.promises.lstat(archivePath);
      if (!stats.isFile() || stats.isSymbolicLink()) continue;
      await verify(archivePath);
      candidates.push({ archivePath, checksumPath: archivePath + '.sha256', modifiedAt: stats.mtimeMs });
    } catch (_) {
      // Never prune an archive that cannot be verified; preserve it for operator review.
    }
  }

  candidates.sort((a, b) => b.modifiedAt - a.modifiedAt);
  const removed = [];
  for (const candidate of candidates.slice(retainCount)) {
    await fsImpl.promises.unlink(candidate.archivePath);
    try {
      await fsImpl.promises.unlink(candidate.checksumPath);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    removed.push(path.basename(candidate.archivePath));
  }

  return {
    directory,
    verifiedArchives: candidates.length,
    retained: Math.min(candidates.length, retainCount),
    removed
  };
}

module.exports = { BACKUP_NAME, pruneBackups };
