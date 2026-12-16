const { withSchedulerLock } = require('./schedulerLock');
const decisionService = require('../services/decisionService');
const logger = require('./logger');

const INTERVAL_MS = 15 * 60 * 1000;
const LOCK_TTL_MS = 10 * 60 * 1000;

/**
 * Moves stalled approvals to their escalation role. Runs on every instance, but the
 * scheduler lease means only one of them does the work per tick.
 */
async function escalateStalledDecisions() {
  const { ran, result } = await withSchedulerLock('decision-escalation', LOCK_TTL_MS, () =>
    decisionService.escalateOverdue());
  if (ran && result.length) logger.warn(`[decisions] escalated ${result.length} stalled approval(s)`);
  return result || [];
}

function startDecisionEscalation(io) {
  const timer = setInterval(() => {
    escalateStalledDecisions().catch((error) => logger.warn(`[decisions] escalation failed: ${error.message}`));
  }, INTERVAL_MS);
  timer.unref?.();
  if (io) io.emit?.('decisions:escalation-started');
  return timer;
}

module.exports = { startDecisionEscalation, escalateStalledDecisions, INTERVAL_MS };
