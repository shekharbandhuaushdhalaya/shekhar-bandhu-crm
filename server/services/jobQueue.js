const os = require('os');
const Job = require('../models/Job');
const { runWithTenant } = require('../utils/tenantContext');
const { reportError } = require('../utils/errorTracking');
const config = require('../src/config');
const workerId = `${os.hostname()}:${process.pid}`;
const handlers = new Map();
let timer = null;
let running = false;
function registerJobHandler(type, handler) { handlers.set(type, handler); }
async function enqueue(type, payload = {}, options = {}) {
  if (!options.firmId) {
    throw new Error('Tenant-scoped jobs require a firmId');
  }
  return Job.create({ type, payload, firmId: options.firmId, runAt: options.runAt || new Date(), maxAttempts: options.maxAttempts || 5 });
}
async function processOne() {
  const now = new Date();
  const job = await Job.findOneAndUpdate(
    { status: 'queued', runAt: { $lte: now } },
    { $set: { status: 'processing', lockedAt: now, lockedBy: workerId }, $inc: { attempts: 1 } },
    { sort: { runAt: 1, createdAt: 1 }, returnDocument: 'after' }
  );
  if (!job) return false;

  // Older or manually inserted jobs may predate the enqueue guard. Never run a
  // tenant-scoped handler without a firm context, because tenant model filters
  // intentionally fail open when no AsyncLocalStorage firm is present.
  if (!job.firmId) {
    const reason = 'Tenant-scoped job is missing firmId';
    await Job.updateOne({ _id: job._id }, {
      $set: {
        status: 'dead',
        lastError: reason,
        lockedAt: null
      }
    });
    reportJobDeath(job, reason);
    return true;
  }

  const handler = handlers.get(job.type);
  try {
    if (!handler) throw new Error(`No handler registered for job type: ${job.type}`);
    const result = await runWithTenant({ firmId: job.firmId }, () => handler(job.payload, job));
    await Job.updateOne({ _id: job._id }, { $set: { status: 'completed', result, completedAt: new Date(), lockedAt: null } });
  } catch (err) {
    const dead = job.attempts >= job.maxAttempts;
    const delay = Math.min(300000, 1000 * Math.pow(2, Math.max(0, job.attempts - 1)));
    await Job.updateOne({ _id: job._id }, { $set: { status: dead ? 'dead' : 'queued', runAt: new Date(Date.now() + delay), lastError: err.message, lockedAt: null } });
    // A retry is the queue doing its job. A dead job is a person's problem, and until this
    // line the only trace was a field nobody reads until something is visibly missing.
    if (dead) reportJobDeath(job, err.message, err);
  }
  return true;
}

function reportJobDeath(job, message, cause) {
  const error = new Error(`Job ${job.type} (${job._id}) died after ${job.attempts} attempt(s): ${message}`);
  if (cause && cause.stack) error.stack = cause.stack;
  error.name = 'JobFailure';
  reportError(error, { requestId: `job:${job._id}`, method: 'JOB', path: job.type, user: null });
}
function startWorker() {
  if (timer) return;
  timer = setInterval(() => { if (!running) { running = true; processOne().catch(() => {}).finally(() => { running = false; }); } }, config.workerPollMs);
  timer.unref?.();
}
function stopWorker() { if (timer) clearInterval(timer); timer = null; }
module.exports = { enqueue, registerJobHandler, processOne, startWorker, stopWorker };
