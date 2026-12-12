const { sendInternalError } = require('./sendInternalError');

/**
 * An error whose message is meant for the caller. Anything else that reaches a
 * catch block is a bug, and its message must not be echoed back: it carries
 * collection names, field paths and driver text.
 */
class BusinessError extends Error {
  constructor(message, { status = 400, code } = {}) {
    super(message);
    this.name = 'BusinessError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Ends the response for a caught error: the intended status for input the
 * caller can fix, and a logged 500 with a fixed message for everything else.
 */
function respondWithError(res, err, req, { message = 'Request failed' } = {}) {
  if (err instanceof BusinessError) {
    return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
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
