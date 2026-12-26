/**
 * express-rate-limit's default store is a Map in the process, so N instances allow N times the
 * configured budget. When REDIS_URL is set the counters go to Redis; when it is not, the default
 * store stays and `assertProcessMode` refuses to boot more than one worker without it.
 */
class SharedRateLimitStore {
  constructor({ store, prefix = 'ratelimit:' }) {
    this.store = store;
    this.prefix = prefix;
    this.windowMs = 60_000;
    this.localKeys = false;
  }

  init(options = {}) {
    if (options.windowMs) this.windowMs = options.windowMs;
  }

  async increment(key) {
    const { hits, ttlMs } = await this.store.incrWithTtl(this.prefix + key, this.windowMs);
    return { totalHits: hits, resetTime: new Date(Date.now() + ttlMs) };
  }

  async decrement(key) {
    await this.store.decrement(this.prefix + key);
  }

  async resetKey(key) {
    await this.store.delete(this.prefix + key);
  }
}

/** `null` means "use the library's own store", which is correct for exactly one process. */
function sharedLimiterStore(store, { prefix } = {}) {
  if (!store || store.kind !== 'redis') return null;
  return new SharedRateLimitStore({ store, prefix });
}

module.exports = { SharedRateLimitStore, sharedLimiterStore };
