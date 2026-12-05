const config = require('../src/config');

/** Log an unexpected server error without exposing implementation details to clients. */
function sendInternalError(err, req, res) {
  if (res.headersSent) return;
  console.error(JSON.stringify({
    level: 'error',
    requestId: req.requestId,
    path: req.path,
    method: req.method,
    error: err?.message || String(err),
    stack: config.isProduction ? undefined : err?.stack,
  }));
  return res.status(500).json({ error: 'Internal server error', requestId: req.requestId });
}

module.exports = { sendInternalError };
