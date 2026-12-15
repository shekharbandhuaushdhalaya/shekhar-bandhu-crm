const fs = require('fs');
const path = require('path');
const { createProcessErrorHandlers } = require('../utils/processErrorHandlers');

describe('process error handlers', () => {
  let runtime;
  let shutdown;
  let logger;
  let report;
  let handlers;

  beforeEach(() => {
    runtime = { exit: jest.fn() };
    shutdown = jest.fn();
    logger = { error: jest.fn() };
    report = jest.fn();
    handlers = createProcessErrorHandlers(runtime, shutdown, logger, report);
  });

  test('logs an unhandled rejection and starts graceful shutdown', () => {
    handlers.onUnhandledRejection(new Error('unexpected async failure'));
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(JSON.parse(logger.error.mock.calls[0][0])).toMatchObject({
      level: 'fatal', event: 'unhandled_rejection', error: 'unexpected async failure',
    });
    expect(shutdown).toHaveBeenCalledWith('UNHANDLED_REJECTION');
    expect(runtime.exit).not.toHaveBeenCalled();
  });

  test('normalizes non-Error rejection reasons', () => {
    handlers.onUnhandledRejection('unexpected string rejection');
    expect(JSON.parse(logger.error.mock.calls[0][0]).error).toBe('unexpected string rejection');
    expect(shutdown).toHaveBeenCalledWith('UNHANDLED_REJECTION');
  });

  test('logs an uncaught exception and exits immediately', () => {
    handlers.onUncaughtException(new Error('uncaught failure'));
    expect(JSON.parse(logger.error.mock.calls[0][0])).toMatchObject({
      level: 'fatal', event: 'uncaught_exception', error: 'uncaught failure',
    });
    expect(runtime.exit).toHaveBeenCalledWith(1);
    expect(shutdown).not.toHaveBeenCalled();
  });

  test('reports a fatal rejection to the error tracker before shutting down', () => {
    const error = new Error('async explosion');
    handlers.onUnhandledRejection(error);
    expect(report).toHaveBeenCalledWith(error);
    expect(report.mock.invocationCallOrder[0]).toBeLessThan(shutdown.mock.invocationCallOrder[0]);
  });

  test('reports a fatal exception to the error tracker before exiting', () => {
    const error = new Error('sync explosion');
    handlers.onUncaughtException(error);
    expect(report).toHaveBeenCalledWith(error);
    expect(report.mock.invocationCallOrder[0]).toBeLessThan(runtime.exit.mock.invocationCallOrder[0]);
  });

  test('a throwing tracker cannot stop the shutdown', () => {
    const failingReport = jest.fn(() => { throw new Error('tracker down'); });
    const isolated = createProcessErrorHandlers(runtime, shutdown, logger, failingReport);
    expect(() => isolated.onUncaughtException(new Error('boom'))).not.toThrow();
    expect(runtime.exit).toHaveBeenCalledWith(1);
  });

  test('server.js wires the error tracker into the process handlers', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    expect(source).toMatch(/require\('\.\/utils\/errorTracking'\)/);
    expect(source).toMatch(/createProcessErrorHandlers\(\s*process,\s*gracefulShutdown,\s*console,\s*reportError\s*\)/);
  });
});
