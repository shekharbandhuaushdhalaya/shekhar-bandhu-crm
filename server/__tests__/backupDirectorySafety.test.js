const fs = require('fs');
const os = require('os');
const path = require('path');
const { prepareBackupDirectory } = require('../utils/backupDirectorySafety');

describe('backup directory permissions', () => {
  let root;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-backup-dir-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('creates a backup directory with owner-only permissions', () => {
    const directory = path.join(root, 'new-backups');
    expect(prepareBackupDirectory(directory)).toBe(directory);
    expect(fs.statSync(directory).mode & 0o777).toBe(0o700);
  });

  test('tightens permissions on an existing backup directory', () => {
    const directory = path.join(root, 'existing-backups');
    fs.mkdirSync(directory, { mode: 0o755 });
    fs.chmodSync(directory, 0o755);

    prepareBackupDirectory(directory);

    expect(fs.statSync(directory).mode & 0o777).toBe(0o700);
  });

  test('rejects a backup directory path that is a symbolic link', () => {
    const target = path.join(root, 'target');
    const link = path.join(root, 'backup-link');
    fs.mkdirSync(target);
    fs.symlinkSync(target, link, 'dir');

    expect(() => prepareBackupDirectory(link)).toThrow('real directory');
  });
});
