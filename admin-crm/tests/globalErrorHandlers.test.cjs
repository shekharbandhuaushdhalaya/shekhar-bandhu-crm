const test = require('node:test');
const assert = require('node:assert/strict');
const { installGlobalErrorHandlers } = require('../.test-dist/utils/globalErrorHandlers.js');

function fakeWindow() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type); },
  };
}

test('a throw outside render reaches the reporter with the screen it happened on', () => {
  const seen = [];
  let handler;
  const errorUtils = { setGlobalHandler: fn => { handler = fn; }, getGlobalHandler: () => undefined };

  installGlobalErrorHandlers({ errorUtils, onError: report => seen.push(report), screen: () => '/invoices' });
  handler(new TypeError('x is not a function'));

  assert.equal(seen.length, 1);
  assert.equal(seen[0].name, 'TypeError');
  assert.equal(seen[0].screen, '/invoices');
});

test('a web script error and a rejected promise both report', () => {
  const seen = [];
  const window = fakeWindow();
  installGlobalErrorHandlers({ window, onError: report => seen.push(report) });
  window.listeners.get('error')({ error: new Error('script') });
  window.listeners.get('unhandledrejection')({ reason: 'async boom' });
  assert.deepEqual(seen.map(r => r.message), ['script', 'async boom']);
});

test('a thrown non-error is still reported, because silence is worse than a vague line', () => {
  const seen = [];
  let handler;
  installGlobalErrorHandlers({
    errorUtils: { setGlobalHandler: fn => { handler = fn; }, getGlobalHandler: () => undefined },
    onError: report => seen.push(report),
  });
  handler('string thrown');
  assert.equal(seen[0].name, 'NonErrorThrown');
  assert.equal(seen[0].message, 'string thrown');
});

test('the teardown restores the previous handler and removes the listeners', () => {
  const previous = () => {};
  let current = previous;
  const window = fakeWindow();
  const stop = installGlobalErrorHandlers({
    errorUtils: { setGlobalHandler: fn => { current = fn; }, getGlobalHandler: () => previous },
    window,
    onError: () => {},
  });

  assert.notEqual(current, previous);
  stop();
  assert.equal(current, previous);
  assert.equal(window.listeners.size, 0);
});
