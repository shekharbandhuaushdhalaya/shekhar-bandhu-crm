const config = require('../src/config');
const { reportError } = require('./errorTracking');
const { fingerprintOf } = require('./errorFingerprint');

/**
 * Log an unexpected server error without exposing implementation details to clients.
 * `extra` carries an optional `code` so a handler can keep a stable domain code,
 * an optional `message` for the one user-facing sentence a handler wants to
 * keep, and `success: false` for the legacy envelope some clients still read.
 */
function logServerError(err, req) {
  console.error(JSON.stringify({
    level: 'error',
    requestId: req.requestId,
    path: req.path,
    method: req.method,
    fingerprint: fingerprintOf(err),
    error: err?.message || String(err),
    stack: config.isProduction ? undefined : err?.stack,
  }));
  reportError(err, req);
}

/**
 * For the few endpoints that answer with a page rather than JSON — the OAuth
 * popups. They still need the same logging and error tracking as a JSON 500.
 */
function sendInternalError(err, req, res, extra = {}) {
  if (res.headersSent) return;
  logServerError(err, req);
  const body = {
    ...(extra.success === false ? { success: false } : {}),
    error: extra.message || 'Internal server error',
    requestId: req.requestId,
    code: extra.code || 'INTERNAL_ERROR',
  };
  return res.status(500).json(body);
}

module.exports = { sendInternalError, logServerError };
