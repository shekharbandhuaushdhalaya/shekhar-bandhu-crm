/**
 * The application keeps a few things in process memory. None of them are wrong
 * while there is one instance; all of them change behaviour when there are two.
 * The process cannot count its own siblings, so the operator declares the count
 * with INSTANCE_COUNT (or WEB_CONCURRENCY) and the server logs what that number costs — unless
 * REDIS_URL is set, in which case all three move to the shared store and there is nothing to log.
 */
const RISKS = [
  {
    id: 'rate-limit',
    detail: 'express-rate-limit uses its in-memory store, so each instance enforces the limit separately: N instances allow N times the configured budget.',
  },
  {
    id: 'socket-io',
    detail: 'Socket.IO has no Redis adapter, so a room emit reaches only the sockets connected to the instance that emitted it.',
  },
  {
    id: 'error-tracking',
    detail: 'The error tracker de-duplicates within a 60 s window held in memory, so a storm is reported up to once per instance.',
  },
];

function describeSingleInstanceRisks(env = process.env) {
  const raw = String(env.INSTANCE_COUNT || '').trim();
  const parsed = Number.parseInt(raw || '1', 10);
  const instances = Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
  const invalid = Boolean(raw) && instances !== parsed;

  const shared = Boolean(env.REDIS_URL);
  if (instances <= 1) {
    return { instances, shared, warnings: invalid ? [`INSTANCE_COUNT="${raw}" is not a positive integer; assuming 1`] : [] };
  }
  if (shared) return { instances, shared, warnings: [] };
  return {
    instances,
    shared,
    warnings: RISKS.map(risk => `INSTANCE_COUNT=${instances}: ${risk.detail}`),
  };
}

module.exports = { describeSingleInstanceRisks, RISKS };
