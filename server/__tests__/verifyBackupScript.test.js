const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

describe('verify-backup CLI', () => {
  let directory;
  let archive;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-verify-backup-'));
    archive = path.join(directory, 'backup.archive.gz');
    fs.writeFileSync(archive, 'sample backup bytes');
    const digest = crypto.createHash('sha256').update('sample backup bytes').digest('hex');
    fs.writeFileSync(archive + '.sha256', digest + '  ' + path.basename(archive) + '\n');
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  test('reports success for a valid archive and sidecar without changing them', () => {
    const beforeArchive = fs.readFileSync(archive);
    const beforeSidecar = fs.readFileSync(archive + '.sha256');
    const result = spawnSync(process.execPath, [path.join(__dirname, '../scripts/verify-backup.js'), archive], {
      encoding: 'utf8',
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Backup integrity verified.');
    expect(fs.readFileSync(archive)).toEqual(beforeArchive);
    expect(fs.readFileSync(archive + '.sha256')).toEqual(beforeSidecar);
  });

  test('returns failure for a corrupted archive', () => {
    fs.appendFileSync(archive, 'tampered');
    const result = spawnSync(process.execPath, [path.join(__dirname, '../scripts/verify-backup.js'), archive], {
      encoding: 'utf8',
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('does not match');
  });

  test('returns usage status when no archive is supplied', () => {
    const result = spawnSync(process.execPath, [path.join(__dirname, '../scripts/verify-backup.js')], {
      encoding: 'utf8',
    });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('Usage:');
  });
});
