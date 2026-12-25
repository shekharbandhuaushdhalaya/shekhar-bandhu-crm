const express = require('express');
const rateLimit = require('express-rate-limit');
const { validate } = require('../../middleware/validate');
const { clientErrorSchema } = require('../../validation/schemas');
const { reportError } = require('../../utils/errorTracking');
const { clientErrorReportingEnabled } = require('../../utils/featureFlags');
const logger = require('../../utils/logger');

const router = express.Router();

// A crashed app cannot always present a token — the crash may be in the login screen itself —
// so this endpoint is unauthenticated like the CSP report endpoint. The ceiling is the
// limiter, the 16 kB body cap at the mount point, the fixed field list in the schema, and
// reportError's own 20-events-a-minute budget.
const clientErrorLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many crash reports' },
});

router.post('/', clientErrorLimiter, validate(clientErrorSchema), (req, res) => {
  // CLIENT_ERROR_REPORTING=false stops the report here: the app still gets its 204, so a
  // crashed screen does not also show a network error, but nothing is logged or sent.
  if (!clientErrorReportingEnabled()) return res.status(204).end();

  const body = req.body;
  const error = new Error(body.message);
  error.name = body.name || 'ClientError';
  if (body.stack) error.stack = body.stack;

  logger.error(JSON.stringify({
    level: 'error',
    event: 'client_error',
    screen: body.screen,
    platform: body.platform,
    appVersion: body.appVersion,
    signature: body.signature,
    requestId: req.requestId,
  }));

  reportError(error, {
    requestId: req.requestId,
    method: 'CLIENT',
    path: body.screen || 'unknown-screen',
    user: body.userId ? { id: body.userId } : null,
    componentStack: body.componentStack,
    platform: body.platform,
    appVersion: body.appVersion,
    signature: body.signature,
  });

  res.status(204).end();
});

module.exports = { router, clientErrorLimiter };
