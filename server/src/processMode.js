/**
 * Two instances with in-process state are two different applications: rate limits double, a room
 * emit reaches half the sockets, and a dedupe window is per process. The server cannot count its
 * own siblings, so it reads the count the platform sets (WEB_CONCURRENCY, or the legacy
 * INSTANCE_COUNT) and refuses to start in a shape it cannot honour.
 */
function processMode(env = process.env) {
  const raw = String(env.WEB_CONCURRENCY ?? env.INSTANCE_COUNT ?? '1').trim();
  const parsed = Number.parseInt(raw, 10);
  const concurrency = Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
  return {
    concurrency,
    declared: raw,
    invalid: raw !== '' && concurrency !== parsed,
    hasRedis: Boolean(env.REDIS_URL),
  };
}

function assertProcessMode(env = process.env) {
  const mode = processMode(env);
  if (mode.concurrency > 1 && !mode.hasRedis) {
    const error = new Error(
      `Refusing to start ${mode.concurrency} workers without REDIS_URL. ` +
      'Rate limits, realtime rooms and alert de-duplication would each be per process. ' +
      'Set REDIS_URL, or WEB_CONCURRENCY=1.',
    );
    error.code = 'MULTI_PROCESS_WITHOUT_REDIS';
    throw error;
  }
  return mode;
}

module.exports = { assertProcessMode, processMode };
