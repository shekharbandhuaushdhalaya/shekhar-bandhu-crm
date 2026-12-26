const AutomationRule = require('../models/AutomationRule');
const Job = require('../models/Job');
const { TYPES: AUTOMATION_RULE_TYPES } = require('../services/automationRules');
const { latestRunPerName, RETENTION_PURGE } = require('./scheduledJobRun');

const QUERY_BUDGET_MS = 1500;
const HOUR_MS = 60 * 60 * 1000;
// One row per firm per rule type; the cap keeps this probe bounded on a large deployment.
const MAX_RULE_ROWS = 5000;

/**
 * How often each scheduled job is meant to run, and therefore when it is late.
 *
 * The automation entries are built from the rule registry rather than typed, so a rule type
 * added later appears here without anybody remembering to add it. The two jobs that are not
 * rules - the six-hourly expiry sweep and the daily digest - are named after the lease they
 * take in utils/schedulerLock.js.
 */
const SCHEDULER_INTERVALS_MS = Object.freeze({
  'expiry-watch': 6 * HOUR_MS,
  'daily-digest': 24 * HOUR_MS,
  // Weekly, from the cron job in render.yaml. A missed run is invisible from inside the process,
  // so the job writes a row and this entry turns a stale row into 'late'.
  [RETENTION_PURGE]: 7 * 24 * HOUR_MS,
  ...Object.fromEntries(AUTOMATION_RULE_TYPES.map(type => [`automation:${type}`, 24 * HOUR_MS])),
});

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

// The newest recorded run per scheduler. Only AutomationRule records a run time today; the
// digest and expiry sweeps leave no trace after their lease is released, so they read null
// rather than a guessed value.
async function readSchedulerRuns() {
  const [rows, jobs] = await Promise.all([
    AutomationRule.find({ lastRunAt: { $ne: null } })
      .select('type lastRunAt')
      .limit(MAX_RULE_ROWS)
      .maxTimeMS(QUERY_BUDGET_MS)
      .lean(),
    // A job recorded outside the API process keeps its own trail; a failure on the way to that
    // write must not turn the readiness probe unready, so it reports as no runs.
    latestRunPerName({ budgetMs: QUERY_BUDGET_MS }).catch(() => ({})),
  ]);
  const runs = {};
  for (const row of rows) {
    if (!runs[row.type] || row.lastRunAt > runs[row.type]) runs[row.type] = row.lastRunAt;
  }
  for (const [name, run] of Object.entries(jobs)) runs[name] = run.lastRunAt;
  return runs;
}

/**
 * One entry per scheduler: when it last ran and whether that is too long ago.
 *
 * 'late' means older than twice the interval, so a single missed tick is not an alarm. A
 * scheduler with no recorded run reports nulls and 'ok': a fresh deployment has not run
 * anything yet, and a digest that has never fired must not page the operator on day one.
 * Lag is information; it never changes the readiness status code.
 */
function buildSchedulerHealth({ runs = {}, now = new Date() } = {}) {
  return Object.entries(SCHEDULER_INTERVALS_MS).map(([name, intervalMs]) => {
    const key = name.startsWith('automation:') ? name.slice('automation:'.length) : name;
    const lastRunAt = runs[key] || null;
    if (!lastRunAt) return { name, lastRunAt: null, ageSeconds: null, status: 'ok' };
    const ageMs = Math.max(0, now.getTime() - new Date(lastRunAt).getTime());
    return {
      name,
      lastRunAt,
      ageSeconds: Math.round(ageMs / 1000),
      status: ageMs > intervalMs * 2 ? 'late' : 'ok',
    };
  });
}

function createHealthHandlers(mongoose, runtime = process, env = process.env, workloadReader = readWorkload, schedulerReader = readSchedulerRuns, clock = () => new Date()) {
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
      try {
        payload.schedulers = buildSchedulerHealth({ runs: await schedulerReader(), now: clock() });
      } catch (err) {
        payload.schedulers = { error: err.message };
      }
    }
    res.status(dbConnected ? 200 : 503).json(payload);
  }
  return { healthHandler, readinessHandler };
}
module.exports = {
  createHealthHandlers,
  readWorkload,
  readSchedulerRuns,
  buildSchedulerHealth,
  SCHEDULER_INTERVALS_MS,
};
