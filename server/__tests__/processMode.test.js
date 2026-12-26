const { assertProcessMode, processMode } = require('../src/processMode');

describe('the process shape the server will accept', () => {
  test('one worker and no Redis is the untouched single-instance deployment', () => {
    expect(assertProcessMode({})).toEqual({ concurrency: 1, declared: '1', invalid: false, hasRedis: false });
  });

  test('two workers without REDIS_URL refuse to boot, naming the variable', () => {
    let error;
    try {
      assertProcessMode({ WEB_CONCURRENCY: '2' });
    } catch (thrown) {
      error = thrown;
    }
    expect(error).toBeDefined();
    expect(error.code).toBe('MULTI_PROCESS_WITHOUT_REDIS');
    expect(error.message).toContain('REDIS_URL');
    expect(error.message).toContain('WEB_CONCURRENCY=1');
  });

  test('two workers with REDIS_URL is the shape the shared store exists for', () => {
    expect(assertProcessMode({ WEB_CONCURRENCY: '4', REDIS_URL: 'redis://cache:6379' }))
      .toEqual({ concurrency: 4, declared: '4', invalid: false, hasRedis: true });
  });

  test('the legacy INSTANCE_COUNT is still read', () => {
    expect(processMode({ INSTANCE_COUNT: '3' }).concurrency).toBe(3);
    expect(() => assertProcessMode({ INSTANCE_COUNT: '3' })).toThrow(/REDIS_URL/);
  });

  test('WEB_CONCURRENCY wins over INSTANCE_COUNT when both are set', () => {
    expect(processMode({ WEB_CONCURRENCY: '2', INSTANCE_COUNT: '5' }).concurrency).toBe(2);
  });

  test('a value that is not a positive integer is flagged and treated as one worker', () => {
    const mode = processMode({ WEB_CONCURRENCY: 'two' });
    expect(mode.concurrency).toBe(1);
    expect(mode.invalid).toBe(true);
    expect(assertProcessMode({ WEB_CONCURRENCY: 'two' }).concurrency).toBe(1);
  });

  test('an empty value is the default, not an invalid one', () => {
    expect(processMode({ WEB_CONCURRENCY: '' }).invalid).toBe(false);
  });
});
