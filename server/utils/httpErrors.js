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

// Our own domain codes are SCREAMING_SNAKE strings (INSUFFICIENT_STOCK,
// BATCH_RECALL_HOLD). Driver and filesystem codes look similar enough to need
// naming explicitly, and they are the ones whose messages carry paths and
// internals, so the denylist is the point rather than a detail.
const SYSTEM_CODE = /^(E[A-Z]{2,}|ERR_[A-Z_]+|MODULE_NOT_FOUND|ENOTFOUND|EAI_AGAIN)$/;

function isDomainCode(code) {
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{2,}$/.test(code) && !SYSTEM_CODE.test(code);
}

/**
 * A drop-in replacement for `err.message` in a response body.
 *
 * The message is kept when the handler can tell it was written for the caller —
 * a BusinessError, an explicit 4xx status, or one of our domain codes. Anything
 * else is a bug or an infrastructure failure whose text names collections,
 * field paths or files, so the caller gets `fallback` and the code field.
 */
function safeMessage(err, fallback = 'Request failed') {
  if (err instanceof BusinessError) return err.message;
  if (isDomainCode(err?.code)) return err.message;
  if (isClientStatus(err?.status ?? err?.statusCode)) return err.message;
  if ((err?.name === 'ValidationError' || err?.name === 'ValidatorError') && typeof err.message === 'string') {
    return err.message;
  }
  return fallback;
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
  if (isDomainCode(err?.code)) {
    // Coded domain errors predate BusinessError and carry no status; the caller
    // can act on them, so they keep 400 and their message.
    return res.status(400).json({ error: err.message, code: err.code });
  }
  if (err?.name === 'CastError') {
    return res.status(400).json({ error: 'Invalid value', code: 'INVALID_VALUE' });
  }
  if (err?.code === 11000) {
    return res.status(409).json({ error: 'A record with these details already exists', code: 'DUPLICATE_KEY' });
  }
  return sendInternalError(err, req, res, { message });
}

module.exports = { BusinessError, respondWithError, isClientStatus, isDomainCode, safeMessage };
