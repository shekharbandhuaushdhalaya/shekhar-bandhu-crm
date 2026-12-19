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
  const { ran, result } = await withSchedulerLock('decision-escalation', LOCK_TTL_MS, async () => {
    const escalated = await decisionService.escalateOverdue();
    const expired = await decisionService.expireExhausted();
    return { escalated, expired };
  });
  if (ran && result.escalated.length) logger.warn(`[decisions] escalated ${result.escalated.length} stalled approval(s)`);
  if (ran && result.expired.length) logger.warn(`[decisions] expired ${result.expired.length} approval(s) nobody answered`);
  return result || { escalated: [], expired: [] };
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
