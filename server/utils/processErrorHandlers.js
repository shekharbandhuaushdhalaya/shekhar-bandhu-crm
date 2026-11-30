function createProcessErrorHandlers(runtime, shutdown, logger = console) {
  function onUnhandledRejection(reason) {
    const error = reason instanceof Error ? reason : new Error(String(reason));
    logger.error(JSON.stringify({ level: 'fatal', event: 'unhandled_rejection', error: error.message, stack: error.stack }));
    shutdown('UNHANDLED_REJECTION');
  }

  function onUncaughtException(error) {
    logger.error(JSON.stringify({ level: 'fatal', event: 'uncaught_exception', error: error.message, stack: error.stack }));
    runtime.exit(1);
  }

  return { onUnhandledRejection, onUncaughtException };
}

module.exports = { createProcessErrorHandlers };
