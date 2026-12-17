const SchedulerLock = require('../models/SchedulerLock');

// Two app instances (a rolling deploy, a scaled dyno, a PM2 cluster) each run
// the same in-process schedulers, so every scheduled job would fire once per
// instance: duplicate alerts, duplicate digest emails. A short lease in Mongo
// elects one runner per tick. The lease is taken with a conditional upsert, so
// the loser gets a duplicate-key error instead of a second copy of the job.
const OWNER = `${process.env.INSTANCE_ID || 'instance'}:${process.pid}`;

async function acquire(name, ttlMs) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);
  try {
    const lock = await SchedulerLock.findOneAndUpdate(
      { _id: name, $or: [{ expiresAt: { $lte: now } }, { expiresAt: null }] },
      { $set: { owner: OWNER, acquiredAt: now, expiresAt } },
      { upsert: true, returnDocument: 'after' }
    );
    return Boolean(lock);
  } catch (error) {
    // A live lease held by another instance makes the upsert collide on _id.
    if (error && error.code === 11000) return false;
    throw error;
  }
}

async function release(name) {
  await SchedulerLock.deleteOne({ _id: name, owner: OWNER });
}

/**
 * Runs `task` only if this instance wins the named lease.
 * The lease outlives a crashed runner so a dead instance cannot block the job
 * forever, and it is released on completion so the next tick runs immediately.
 */
async function withSchedulerLock(name, ttlMs, task) {
  const acquired = await acquire(name, ttlMs);
  if (!acquired) return { ran: false };
  try {
    return { ran: true, result: await task() };
  } finally {
    await release(name).catch(() => {});
  }
}

module.exports = { withSchedulerLock };
