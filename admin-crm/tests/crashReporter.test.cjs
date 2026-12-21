const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (request === 'react-native') return { Platform: { OS: 'ios' } };
  if (request === './api/core' && parent?.filename?.endsWith('/utils/crashReporter.js')) {
    return { API_BASE: 'http://api.example.test/api' };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const { createCrashReporter, sanitiseCrashReport } = require('../.test-dist/utils/crashReporter.js');
Module._load = originalLoad;

function recordingFetch(result = { ok: true, status: 204 }) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return result;
  };
  return { calls, impl };
}

test('sends a capped report to this installation, not to a vendor', async () => {
  const { calls, impl } = recordingFetch();
  const report = createCrashReporter({ fetchImpl: impl, appVersion: '2.1.0' });

  const sent = await report({ name: 'TypeError', message: 'x is not a function', stack: 'at Foo', screen: '/doctors', userId: 'u1' });

  assert.equal(sent, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'http://api.example.test/api/client-errors');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(calls[0].body, {
    name: 'TypeError',
    message: 'x is not a function',
    stack: 'at Foo',
    screen: '/doctors',
    userId: 'u1',
    platform: 'ios',
    appVersion: '2.1.0',
  });
});

test('a message longer than the server accepts is clipped, not rejected', () => {
  const body = sanitiseCrashReport({ message: 'a'.repeat(900), stack: 'b'.repeat(9000) });
  assert.equal(body.message.length, 500);
  assert.equal(body.stack.length, 4000);
});

test('a report with no message is not worth sending', () => {
  assert.equal(sanitiseCrashReport({ message: '   ' }), null);
  assert.equal(sanitiseCrashReport({}), null);
});

test('stops after five reports in one run, so a render loop cannot flood the server', async () => {
  const { calls, impl } = recordingFetch();
  const report = createCrashReporter({ fetchImpl: impl, maxPerSession: 5 });

  for (let i = 0; i < 9; i += 1) await report({ message: `crash ${i}` });

  assert.equal(calls.length, 5);
});

test('a failing network returns false and never throws', async () => {
  const report = createCrashReporter({ fetchImpl: async () => { throw new Error('offline'); } });
  assert.equal(await report({ message: 'boom' }), false);
});

test('a 500 from the server is reported as not sent', async () => {
  const { impl } = recordingFetch({ ok: false, status: 500 });
  const report = createCrashReporter({ fetchImpl: impl });
  assert.equal(await report({ message: 'boom' }), false);
});

test('no base URL means no request, because guessing a host would leak the report', async () => {
  const { calls, impl } = recordingFetch();
  const report = createCrashReporter({ baseUrl: '', fetchImpl: impl });
  assert.equal(await report({ message: 'boom' }), false);
  assert.equal(calls.length, 0);
});
