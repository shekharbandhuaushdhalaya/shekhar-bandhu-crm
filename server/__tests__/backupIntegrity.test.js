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
    expect(checksumFile).toBe(`${expected}  backup.archive.gz\n`);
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

  test('verifies an archive against its matching SHA-256 sidecar', async () => {
    const { verifyBackupIntegrity } = require('../utils/backupIntegrity');
    const contents = Buffer.from('verified backup archive');
    fs.writeFileSync(archive, contents);
    const checksum = crypto.createHash('sha256').update(contents).digest('hex');
    fs.writeFileSync(archive + '.sha256', checksum + '  ' + path.basename(archive) + '\n');

    await expect(verifyBackupIntegrity(archive)).resolves.toMatchObject({
      archivePath: archive,
      checksumPath: archive + '.sha256',
      checksum,
    });
  });

  test('refuses to verify an archive when the checksum sidecar is missing', async () => {
    const { verifyBackupIntegrity } = require('../utils/backupIntegrity');
    fs.writeFileSync(archive, 'backup contents');

    await expect(verifyBackupIntegrity(archive)).rejects.toThrow('sidecar not found');
  });

  test('rejects an archive whose contents no longer match the sidecar', async () => {
    const { verifyBackupIntegrity } = require('../utils/backupIntegrity');
    fs.writeFileSync(archive, 'original backup');
    const checksum = crypto.createHash('sha256').update('original backup').digest('hex');
    fs.writeFileSync(archive + '.sha256', checksum + '  ' + path.basename(archive) + '\n');
    fs.appendFileSync(archive, 'modified');

    await expect(verifyBackupIntegrity(archive)).rejects.toThrow('does not match');
  });

  test('rejects a sidecar that names a different archive', async () => {
    const { verifyBackupIntegrity } = require('../utils/backupIntegrity');
    fs.writeFileSync(archive, 'backup contents');
    const checksum = crypto.createHash('sha256').update('backup contents').digest('hex');
    fs.writeFileSync(archive + '.sha256', checksum + '  different.archive.gz\n');

    await expect(verifyBackupIntegrity(archive)).rejects.toThrow('does not identify');
  });

});
