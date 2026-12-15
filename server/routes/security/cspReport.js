const express = require('express');
const rateLimit = require('express-rate-limit');
const logger = require('../../utils/logger');
const { validate } = require('../../middleware/validate');
const { cspReportSchema } = require('../../validation/schemas');

const router = express.Router();

// Browsers send whatever the page contained, including URLs with query strings.
// Keep the origin and path, drop the rest: a report is a diagnostic, not a place
// to persist a session token from a Referer header.
const MAX_FIELD = 300;
function scrubUri(value) {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`.slice(0, MAX_FIELD);
  } catch {
    return value.slice(0, MAX_FIELD);
  }
}

function text(value) {
  return typeof value === 'string' ? value.slice(0, MAX_FIELD) : undefined;
}

// Legacy `report-uri` posts {"csp-report": {...}}. The Reporting API posts an
// array of {type, body}. Both arrive here.
function firstViolation(body) {
  if (!body) return null;
  if (body['csp-report']) return body['csp-report'];
  if (Array.isArray(body)) {
    const entry = body.find(item => item && item.type === 'csp-violation');
    return entry ? entry.body : null;
  }
  return null;
}

// Reports are unauthenticated by design: the browser sends them, and there is no
// token on the page at the moment of the violation. The ceiling is therefore the
// limiter, the body cap at the mount point, and the fixed field list below —
// nothing from the request is stored or echoed back.
const cspReportLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many reports' },
});

router.post('/', cspReportLimiter, validate(cspReportSchema), (req, res) => {
  const violation = firstViolation(req.body);
  if (violation) {
    logger.warn('[csp]', JSON.stringify({
      directive: text(violation['effective-directive'] || violation['violated-directive']),
      blocked: scrubUri(violation['blocked-uri']),
      document: scrubUri(violation['document-uri']),
      source: scrubUri(violation['source-file']),
      line: Number.isInteger(violation['line-number']) ? violation['line-number'] : undefined,
      disposition: text(violation.disposition),
    }));
  }
  res.status(204).end();
});

module.exports = { router, cspReportLimiter, scrubUri, firstViolation };
