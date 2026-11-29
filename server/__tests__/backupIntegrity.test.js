const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { finalizeBackup } = require('../utils/backupIntegrity');

describe('backup integrity finalization', () => {
  let directory;
  let temporaryArchive;
  let archive;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-backup-test-'));
    temporaryArchive = path.join(directory, 'backup.archive.gz.partial');
    archive = path.join(directory, 'backup.archive.gz');
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  test('publishes a non-empty archive with a matching SHA-256 sidecar', async () => {
    const contents = Buffer.from('test backup archive contents');
    fs.writeFileSync(temporaryArchive, contents);

    const result = await finalizeBackup(temporaryArchive, archive);
    const expected = crypto.createHash('sha256').update(contents).digest('hex');
    const checksumFile = fs.readFileSync(result.checksumPath, 'utf8');

    expect(fs.readFileSync(archive)).toEqual(contents);
    expect(result.checksum).toBe(expected);
    expect(checksumFile).toBe(`${expected}  backup.archive.gz\\n`);
    expect(fs.existsSync(temporaryArchive)).toBe(false);
    expect(fs.statSync(archive).mode & 0o777).toBe(0o600);
    expect(fs.statSync(result.checksumPath).mode & 0o777).toBe(0o600);
  });

  test('rejects and removes an empty archive instead of publishing it', async () => {
    fs.writeFileSync(temporaryArchive, '');

    await expect(finalizeBackup(temporaryArchive, archive)).rejects.toThrow('empty or invalid');
    expect(fs.existsSync(archive)).toBe(false);
    expect(fs.existsSync(`${archive}.sha256`)).toBe(false);
    expect(fs.existsSync(temporaryArchive)).toBe(false);
  });
});
