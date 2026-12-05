function createHealthHandlers(mongoose, runtime = process, env = process.env) {
  const isDatabaseConnected = () => mongoose.connection.readyState === 1;
  function healthHandler(req, res) {
    res.status(200).json({ status: 'ok', db: isDatabaseConnected() ? 'connected' : 'disconnected', uptime: runtime.uptime(), version: env.APP_VERSION || '1.0.0', requestId: req.requestId });
  }
  function readinessHandler(req, res) {
    const dbConnected = isDatabaseConnected();
    res.status(dbConnected ? 200 : 503).json({ ready: dbConnected, db: dbConnected ? 'connected' : 'disconnected', requestId: req.requestId });
  }
  return { healthHandler, readinessHandler };
}
module.exports = { createHealthHandlers };
