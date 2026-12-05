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
function registerRequestLogTokens(morgan) {
  morgan.token('request-path', req => req.path);
  morgan.token('request-id', req => req.requestId);
}

module.exports = { formatRequestLog, registerRequestLogTokens };
