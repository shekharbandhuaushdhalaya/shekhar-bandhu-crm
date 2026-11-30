const fs = require('fs');

function prepareBackupDirectory(directory, fsImpl = fs) {
  fsImpl.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const stats = fsImpl.lstatSync(directory);
  if (stats.isSymbolicLink() || !stats.isDirectory()) {
    throw new Error('BACKUP_DIR must be a real directory, not a symbolic link or file');
  }
  fsImpl.chmodSync(directory, 0o700);
  return directory;
}

module.exports = { prepareBackupDirectory };
