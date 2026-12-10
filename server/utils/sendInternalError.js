const config = require('../src/config');

/**
 * Log an unexpected server error without exposing implementation details to clients.
 * `extra` carries an optional `code` so a handler can keep a stable domain code
 * while still hiding the underlying message.
 */
function sendInternalError(err, req, res, extra = {}) {
  if (res.headersSent) return;
  console.error(JSON.stringify({
    level: 'error',
    requestId: req.requestId,
    path: req.path,
    method: req.method,
    error: err?.message || String(err),
    stack: config.isProduction ? undefined : err?.stack,
  }));
  const body = { error: 'Internal server error', requestId: req.requestId };
  if (extra.code) body.code = extra.code;
  return res.status(500).json(body);
}

module.exports = { sendInternalError };
