function formatRequestLog(tokens, req, res, timestamp = new Date().toISOString()) {
  return JSON.stringify({
    timestamp,
    level: 'info',
    event: 'http_request',
    method: tokens.method(req, res),
    path: tokens['request-path'](req, res),
    status: Number(tokens.status(req, res)),
    responseTimeMs: Number(tokens['response-time'](req, res)),
    requestId: tokens['request-id'](req, res),
  });
}

// Morgan does not provide request-path or request-id by default. Register both
// so formatRequestLog never calls an undefined token (that crashed the process).
function redactRequestPath(path) {
  return String(path || '').replace(new RegExp('(/api/public/(?:batch|pack)-verification/)[a-f0-9]{64}(?=/|$)', 'i'), '$1[redacted]');
}

function registerRequestLogTokens(morgan) {
  morgan.token('request-path', req => redactRequestPath(req.path));
  morgan.token('request-id', req => req.requestId);
}

module.exports = { formatRequestLog, registerRequestLogTokens, redactRequestPath };
