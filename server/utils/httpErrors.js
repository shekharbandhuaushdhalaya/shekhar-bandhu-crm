const { sendInternalError } = require('./sendInternalError');

/**
 * An error whose message is meant for the caller. Anything else that reaches a
 * catch block is a bug, and its message must not be echoed back: it carries
 * collection names, field paths and driver text.
 *
 * `extra` is spread into the response body, for the endpoints that return a
 * field alongside the message (a shortage list, the offending field name).
 */
class BusinessError extends Error {
  constructor(message, { status = 400, code, extra } = {}) {
    super(message);
    this.name = 'BusinessError';
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

function isClientStatus(value) {
  return Number.isInteger(value) && value >= 400 && value < 500;
}

/**
 * Ends the response for a caught error: the intended status for input the
 * caller can fix, and a logged 500 with a fixed message for everything else.
 *
 * An error carrying an explicit 4xx `status`/`statusCode` counts as intended
 * for the caller. That covers the validation helpers that predate
 * BusinessError and set `error.status = 400` before throwing.
 */
function respondWithError(res, err, req, { message = 'Request failed', code, extra } = {}) {
  if (err instanceof BusinessError) {
    return res.status(err.status).json({
      error: err.message,
      ...(err.code ? { code: err.code } : {}),
      ...(err.extra || {}),
    });
  }
  const explicitStatus = err?.status ?? err?.statusCode;
  if (isClientStatus(explicitStatus) && typeof err?.message === 'string' && err.message) {
    return res.status(explicitStatus).json({
      error: err.message,
      ...(err.code || code ? { code: err.code || code } : {}),
      ...(extra || {}),
    });
  }
  if (err?.name === 'ValidationError' || err?.name === 'ValidatorError') {
    return res.status(400).json({ error: err.message, code: 'VALIDATION_FAILED' });
  }
  if (err?.name === 'CastError') {
    return res.status(400).json({ error: 'Invalid value', code: 'INVALID_VALUE' });
  }
  if (err?.code === 11000) {
    return res.status(409).json({ error: 'A record with these details already exists', code: 'DUPLICATE_KEY' });
  }
  return sendInternalError(err, req, res, { message });
}

module.exports = { BusinessError, respondWithError };
