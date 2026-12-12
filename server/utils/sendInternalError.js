const config = require('../src/config');
const { reportError } = require('./errorTracking');

/**
 * Log an unexpected server error without exposing implementation details to clients.
 * `extra` carries an optional `code` so a handler can keep a stable domain code,
 * an optional `message` for the one user-facing sentence a handler wants to
 * keep, and `success: false` for the legacy envelope some clients still read.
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
  reportError(err, req);
  const body = {
    ...(extra.success === false ? { success: false } : {}),
    error: extra.message || 'Internal server error',
    requestId: req.requestId,
    code: extra.code || 'INTERNAL_ERROR',
  };
  return res.status(500).json(body);
}

module.exports = { sendInternalError };
