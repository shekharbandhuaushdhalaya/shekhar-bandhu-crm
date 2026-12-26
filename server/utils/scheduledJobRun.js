/**
 * Records that a scheduled job ran, for the readiness probe to read.
 *
 * A job that runs on somebody else's infrastructure - Render's cron, a systemd timer - leaves no
 * trace in the application, so a silent failure looks exactly like a job with nothing to do. The
 * readiness probe compares this row's age with the interval in utils/healthChecks.js and reports
 * the job as late; the platform's own notification then has something to page on.
 */
const ScheduledJobRun = require('../models/ScheduledJobRun');

const RETENTION_PURGE = 'retention-purge';

async function recordRun({ name, startedAt, status = 'ok', summary = {} }) {
  return ScheduledJobRun.create({ name, startedAt, finishedAt: new Date(), status, summary });
}

/** Newest finishedAt per job name. Bounded by the number of scheduled jobs, not by rows. */
async function latestRunPerName({ budgetMs = 1500 } = {}) {
  const rows = await ScheduledJobRun.aggregate([
    { $sort: { name: 1, finishedAt: -1 } },
    { $group: { _id: '$name', finishedAt: { $first: '$finishedAt' }, status: { $first: '$status' } } },
  ]).option({ maxTimeMS: budgetMs });
  return Object.fromEntries(rows.map(row => [row._id, { lastRunAt: row.finishedAt, status: row.status }]));
}

module.exports = { recordRun, latestRunPerName, RETENTION_PURGE };
