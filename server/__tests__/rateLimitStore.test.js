const { createMemoryStore } = require('../utils/sharedStore');
const { SharedRateLimitStore, sharedLimiterStore } = require('../utils/rateLimitStore');

describe('the shared rate-limit store', () => {
  test('increment reports the total and a reset time inside the window', async () => {
    const store = new SharedRateLimitStore({ store: createMemoryStore() });
    store.init({ windowMs: 60_000 });
    const first = await store.increment('1.2.3.4');
    expect(first.totalHits).toBe(1);
    expect(first.resetTime.getTime()).toBeGreaterThan(Date.now());
    expect((await store.increment('1.2.3.4')).totalHits).toBe(2);
  });

  test('keys are namespaced so two limiters do not share a counter', async () => {
    const backing = createMemoryStore();
    const general = new SharedRateLimitStore({ store: backing, prefix: 'rl:general:' });
    const auth = new SharedRateLimitStore({ store: backing, prefix: 'rl:auth:' });
    general.init({ windowMs: 60_000 });
    auth.init({ windowMs: 60_000 });
    await general.increment('ip');
    expect((await auth.increment('ip')).totalHits).toBe(1);
  });

  test('decrement gives a request back and resetKey starts the window again', async () => {
    const store = new SharedRateLimitStore({ store: createMemoryStore() });
    store.init({ windowMs: 60_000 });
    await store.increment('ip');
    await store.increment('ip');
    await store.decrement('ip');
    expect((await store.increment('ip')).totalHits).toBe(2);
    await store.resetKey('ip');
    expect((await store.increment('ip')).totalHits).toBe(1);
  });

  test('a limiter whose window length changes after the first request still uses the store window', async () => {
    const store = new SharedRateLimitStore({ store: createMemoryStore() });
    store.init({ windowMs: 1_000 });
    expect((await store.increment('ip')).totalHits).toBe(1);
    store.init({ windowMs: 2_000 });
    expect((await store.increment('ip')).totalHits).toBe(2);
  });

  test('an in-memory deployment keeps the library store: no shared store is invented', () => {
    expect(sharedLimiterStore(createMemoryStore())).toBeNull();
    expect(sharedLimiterStore(null)).toBeNull();
  });

  test('a Redis store gets a shared limiter store', () => {
    const redisLike = { ...createMemoryStore(), kind: 'redis' };
    const limiter = sharedLimiterStore(redisLike);
    expect(limiter).toBeInstanceOf(SharedRateLimitStore);
    expect(limiter.store).toBe(redisLike);
  });
});
