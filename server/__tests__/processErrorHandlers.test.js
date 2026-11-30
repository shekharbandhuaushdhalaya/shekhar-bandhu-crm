const { createProcessErrorHandlers } = require('../utils/processErrorHandlers');

describe('process error handlers', () => {
  let runtime;
  let shutdown;
  let logger;
  let handlers;

  beforeEach(() => {
    runtime = { exit: jest.fn() };
    shutdown = jest.fn();
    logger = { error: jest.fn() };
    handlers = createProcessErrorHandlers(runtime, shutdown, logger);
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
});
