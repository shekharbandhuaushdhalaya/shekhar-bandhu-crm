function createProcessErrorHandlers(runtime, shutdown, logger = console, report = () => {}) {
  // A crash handler that throws while reporting turns one failure into two, so
  // the reporter is isolated: a broken tracker must not stop the shutdown.
  function reportSafely(error) {
    try { report(error); } catch { /* the log line below already carries the error */ }
  }

  function onUnhandledRejection(reason) {
    const error = reason instanceof Error ? reason : new Error(String(reason));
    logger.error(JSON.stringify({ level: 'fatal', event: 'unhandled_rejection', error: error.message, stack: error.stack }));
    reportSafely(error);
    shutdown('UNHANDLED_REJECTION');
  }

  function onUncaughtException(error) {
    logger.error(JSON.stringify({ level: 'fatal', event: 'uncaught_exception', error: error.message, stack: error.stack }));
    reportSafely(error);
    runtime.exit(1);
  }

  return { onUnhandledRejection, onUncaughtException };
}

module.exports = { createProcessErrorHandlers };
