const fs = require('fs');
const os = require('os');
const path = require('path');
const { pruneBackups } = require('../utils/backupRetention');

describe('verified backup retention', () => {
  let directory;
  const createArchive = (name, modifiedAt) => {
    const archive = path.join(directory, name);
    fs.writeFileSync(archive, 'verified test archive');
    fs.writeFileSync(archive + '.sha256', 'test checksum');
    fs.utimesSync(archive, new Date(modifiedAt), new Date(modifiedAt));
    return archive;
  };
  const name = index => `shekhar-bandhu-2026-12-0${index}T10-00-00-000Z-${index}.archive.gz`;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-backup-retention-'));
  });
  afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

  test('retains the newest verified archives and removes archive/checksum pairs together', async () => {
    const first = createArchive(name(1), 1);
    const second = createArchive(name(2), 2);
    const third = createArchive(name(3), 3);
    const result = await pruneBackups({ directory, retainCount: 2, verify: async () => ({ checksum: 'ok' }) });

    expect(result.verifiedArchives).toBe(3);
    expect(result.retained).toBe(2);
    expect(result.removed).toEqual([path.basename(first)]);
    expect(fs.existsSync(first)).toBe(false);
    expect(fs.existsSync(first + '.sha256')).toBe(false);
    expect(fs.existsSync(second)).toBe(true);
    expect(fs.existsSync(third)).toBe(true);
  });

  test('preserves archives that fail integrity verification', async () => {
    const valid = createArchive(name(1), 1);
    const invalid = createArchive(name(2), 2);
    const result = await pruneBackups({
      directory,
      retainCount: 1,
      verify: async archive => {
        if (archive === invalid) throw new Error('checksum mismatch');
        return { checksum: 'ok' };
      }
    });
    expect(result.verifiedArchives).toBe(1);
    expect(result.removed).toEqual([]);
    expect(fs.existsSync(invalid)).toBe(true);
    expect(fs.existsSync(valid)).toBe(true);
  });

  test('ignores partial files, unrelated files and symbolic links', async () => {
    const valid = createArchive(name(1), 1);
    fs.writeFileSync(path.join(directory, 'unrelated.archive.gz'), 'do not touch');
    fs.writeFileSync(path.join(directory, name(2) + '.partial'), 'partial');
    const outside = path.join(os.tmpdir(), `crm-backup-outside-${process.pid}`);
    fs.writeFileSync(outside, 'outside');
    const link = path.join(directory, name(3));
    fs.symlinkSync(outside, link);
    try {
      const result = await pruneBackups({ directory, retainCount: 1, verify: async () => ({ checksum: 'ok' }) });
      expect(result.verifiedArchives).toBe(1);
      expect(result.removed).toEqual([]);
      expect(fs.existsSync(valid)).toBe(true);
      expect(fs.readFileSync(outside, 'utf8')).toBe('outside');
    } finally {
      fs.rmSync(outside, { force: true });
    }
  });

  test('rejects unsafe retention counts and symbolic-link directories', async () => {
    await expect(pruneBackups({ directory, retainCount: 0 })).rejects.toThrow('between 1 and 3650');
    const target = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-backup-target-'));
    const link = path.join(directory, 'linked-directory');
    fs.symlinkSync(target, link, 'dir');
    try {
      await expect(pruneBackups({ directory: link })).rejects.toThrow('real directory');
    } finally {
      fs.rmSync(target, { recursive: true, force: true });
    }
  });
});
