const config = require('./config');
const { reportError } = require('../utils/errorTracking');

// The last handler in the chain, kept out of app.js so it can be exercised without
// mounting the whole surface.
function centralErrorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  console.error(JSON.stringify({ level: 'error', requestId: req.requestId, path: req.path, method: req.method, error: err.message, stack: config.isProduction ? undefined : err.stack }));
  const status = err.status || 500;
  // A 5xx is an error nobody planned for; a 4xx is a caller's mistake. Only the first is
  // worth a person's attention, and until this line existed the central handler was the one
  // place a thrown error could reach without ever being reported.
  if (status >= 500) reportError(err, req);
  res.status(status).json({ error: status >= 500 && config.isProduction ? 'Internal server error' : (err.message || 'Internal server error'), requestId: req.requestId });
}

module.exports = { centralErrorHandler };
