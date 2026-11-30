const { EventEmitter } = require('events');
const { executeRestore } = require('../utils/restoreExecution');

describe('restore execution safety', () => {
  const options = {
    uri: 'mongodb://localhost:27017/crm_restore_drill',
    archive: '/backups/backup.archive.gz',
    database: 'crm_restore_drill',
  };

  test('does not invoke mongorestore when archive integrity verification fails', async () => {
    const spawnProcess = jest.fn();
    const verifyIntegrity = jest.fn().mockRejectedValue(new Error('checksum mismatch'));
    const logger = { error: jest.fn() };

    const code = await executeRestore({
      ...options, spawnProcess, verifyIntegrity, logger,
    });

    expect(code).toBe(1);
    expect(verifyIntegrity).toHaveBeenCalledWith(options.archive);
    expect(spawnProcess).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith('Backup integrity verification failed:', 'checksum mismatch');
  });

  test('starts mongorestore only after checksum verification and returns success', async () => {
    const child = new EventEmitter();
    const spawnProcess = jest.fn(() => child);
    const verifyIntegrity = jest.fn().mockResolvedValue({});
    const logger = { error: jest.fn() };

    const result = executeRestore({
      ...options, spawnProcess, verifyIntegrity, logger,
    });
    await Promise.resolve();

    expect(spawnProcess).toHaveBeenCalledWith(
      'mongorestore',
      ['--uri', options.uri, '--archive=' + options.archive, '--gzip', '--drop'],
      { stdio: 'inherit' },
    );
    child.emit('exit', 0);
    await expect(result).resolves.toBe(0);
  });

  test('propagates a non-zero mongorestore exit code', async () => {
    const child = new EventEmitter();
    const spawnProcess = jest.fn(() => child);
    const result = executeRestore({
      ...options,
      spawnProcess,
      verifyIntegrity: jest.fn().mockResolvedValue({}),
      logger: { error: jest.fn() },
    });
    await Promise.resolve();

    child.emit('exit', 2);
    await expect(result).resolves.toBe(2);
  });

  test('returns failure when mongorestore cannot be started', async () => {
    const child = new EventEmitter();
    const logger = { error: jest.fn() };
    const result = executeRestore({
      ...options,
      spawnProcess: jest.fn(() => child),
      verifyIntegrity: jest.fn().mockResolvedValue({}),
      logger,
    });
    await Promise.resolve();

    child.emit('error', new Error('mongorestore missing'));
    child.emit('exit', 0);
    await expect(result).resolves.toBe(1);
    expect(logger.error).toHaveBeenCalledWith('mongorestore could not be started:', 'mongorestore missing');
  });

  test('handles a synchronous process-spawn exception', async () => {
    const logger = { error: jest.fn() };
    const code = await executeRestore({
      ...options,
      spawnProcess: jest.fn(() => { throw new Error('spawn failed'); }),
      verifyIntegrity: jest.fn().mockResolvedValue({}),
      logger,
    });

    expect(code).toBe(1);
    expect(logger.error).toHaveBeenCalledWith('mongorestore could not be started:', 'spawn failed');
  });
});
