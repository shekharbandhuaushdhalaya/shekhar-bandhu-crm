const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { executeBackup } = require('../utils/backupExecution');

describe('backup execution safety', () => {
  let directory;
  let archive;
  let temporaryArchive;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-backup-execution-'));
    archive = path.join(directory, 'backup.archive.gz');
    temporaryArchive = archive + '.partial';
  });

  afterEach(() => {
    fs.rmSync(directory, { recursive: true, force: true });
  });

  const options = (overrides = {}) => ({
    uri: 'mongodb://localhost:27017/crm_test',
    archive,
    temporaryArchive,
    logger: { log: jest.fn(), error: jest.fn() },
    ...overrides,
  });

  test('runs mongodump and finalizes only after a successful close event', async () => {
    const child = new EventEmitter();
    const spawnProcess = jest.fn(() => child);
    const finalize = jest.fn().mockResolvedValue({
      archivePath: archive,
      checksumPath: archive + '.sha256',
      sizeBytes: 25,
    });
    const config = options({ spawnProcess, finalize });

    const result = executeBackup(config);
    expect(spawnProcess).toHaveBeenCalledWith(
      'mongodump',
      ['--uri', config.uri, '--archive=' + temporaryArchive, '--gzip'],
      { stdio: 'inherit' },
    );
    expect(finalize).not.toHaveBeenCalled();

    child.emit('close', 0, null);
    await expect(result).resolves.toBe(0);
    expect(finalize).toHaveBeenCalledWith(temporaryArchive, archive);
    expect(config.logger.log).toHaveBeenCalledWith('Backup created:', archive);
  });

  test('removes partial output and preserves a non-zero mongodump exit code', async () => {
    const child = new EventEmitter();
    fs.writeFileSync(temporaryArchive, 'incomplete');
    const finalize = jest.fn();
    const result = executeBackup(options({
      spawnProcess: jest.fn(() => child),
      finalize,
    }));

    child.emit('close', 7, null);
    await expect(result).resolves.toBe(7);
    expect(fs.existsSync(temporaryArchive)).toBe(false);
    expect(finalize).not.toHaveBeenCalled();
  });

  test('removes partial output when mongodump cannot be started', async () => {
    const child = new EventEmitter();
    fs.writeFileSync(temporaryArchive, 'incomplete');
    const finalize = jest.fn();
    const logger = { log: jest.fn(), error: jest.fn() };
    const result = executeBackup(options({
      spawnProcess: jest.fn(() => child),
      finalize,
      logger,
    }));

    child.emit('error', new Error('mongodump missing'));
    child.emit('close', -2, null);
    await expect(result).resolves.toBe(1);
    expect(fs.existsSync(temporaryArchive)).toBe(false);
    expect(finalize).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith('mongodump could not be started:', 'mongodump missing');
  });

  test('cleans partial output after synchronous spawn failure', async () => {
    fs.writeFileSync(temporaryArchive, 'incomplete');
    const result = executeBackup(options({
      spawnProcess: jest.fn(() => { throw new Error('spawn failed'); }),
    }));

    await expect(result).resolves.toBe(1);
    expect(fs.existsSync(temporaryArchive)).toBe(false);
  });

  test('cleans partial output when backup finalization fails', async () => {
    fs.writeFileSync(temporaryArchive, 'incomplete');
    const logger = { log: jest.fn(), error: jest.fn() };
    const child = new EventEmitter();
    const result = executeBackup(options({
      spawnProcess: jest.fn(() => child),
      finalize: jest.fn().mockRejectedValue(new Error('checksum write failed')),
      logger,
    }));

    child.emit('close', 0, null);
    await expect(result).resolves.toBe(1);
    expect(fs.existsSync(temporaryArchive)).toBe(false);
    expect(logger.error).toHaveBeenCalledWith('Backup finalization failed:', 'checksum write failed');
  });

  test('treats a signal-interrupted dump as failure and removes partial output', async () => {
    fs.writeFileSync(temporaryArchive, 'incomplete');
    const child = new EventEmitter();
    const logger = { log: jest.fn(), error: jest.fn() };
    const result = executeBackup(options({
      spawnProcess: jest.fn(() => child),
      logger,
    }));

    child.emit('close', null, 'SIGTERM');
    await expect(result).resolves.toBe(1);
    expect(fs.existsSync(temporaryArchive)).toBe(false);
    expect(logger.error).toHaveBeenCalledWith('mongodump was interrupted by signal:', 'SIGTERM');
  });
});
