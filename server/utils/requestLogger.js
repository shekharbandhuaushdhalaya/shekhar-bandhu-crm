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

module.exports = { formatRequestLog };
