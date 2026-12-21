const AutomationRule = require('../models/AutomationRule');
const Job = require('../models/Job');

const QUERY_BUDGET_MS = 1500;

// What the worker has done lately. Three indexed questions, no collection scans: the point is
// to answer "is the background work moving" in one probe, not to build a dashboard.
async function readWorkload(now = new Date()) {
  const [latestRule, deadJobs, queuedJobs] = await Promise.all([
    AutomationRule.findOne({ lastRunAt: { $ne: null } }).sort({ lastRunAt: -1 }).select('lastRunAt').lean().maxTimeMS(QUERY_BUDGET_MS),
    Job.countDocuments({ status: 'dead' }).maxTimeMS(QUERY_BUDGET_MS),
    Job.countDocuments({ status: 'queued' }).maxTimeMS(QUERY_BUDGET_MS),
  ]);
  const lastAutomationRunAt = latestRule?.lastRunAt || null;
  return {
    lastAutomationRunAt,
    automationAgeMinutes: lastAutomationRunAt ? Math.round((now.getTime() - new Date(lastAutomationRunAt).getTime()) / 60000) : null,
    deadJobs,
    queuedJobs,
  };
}

function createHealthHandlers(mongoose, runtime = process, env = process.env, workloadReader = readWorkload) {
  const isDatabaseConnected = () => mongoose.connection.readyState === 1;
  function healthHandler(req, res) {
    res.status(200).json({
      status: 'ok',
      db: isDatabaseConnected() ? 'connected' : 'disconnected',
      uptime: runtime.uptime(),
      version: env.APP_VERSION || '1.0.0',
      // Render sets this on every deploy; it is the only honest answer to "which commit is
      // this?", because APP_VERSION is a hand-maintained string.
      commit: env.RENDER_GIT_COMMIT || env.GIT_COMMIT || null,
      requestId: req.requestId,
    });
  }
  async function readinessHandler(req, res) {
    const dbConnected = isDatabaseConnected();
    const payload = { ready: dbConnected, db: dbConnected ? 'connected' : 'disconnected', requestId: req.requestId };
    if (dbConnected) {
      // A slow or failing workload query must never turn a ready instance unready; the
      // database is up, and that is what this probe promises.
      try {
        payload.workload = await workloadReader();
      } catch (err) {
        payload.workload = { error: err.message };
      }
    }
    res.status(dbConnected ? 200 : 503).json(payload);
  }
  return { healthHandler, readinessHandler };
}
module.exports = { createHealthHandlers, readWorkload };
