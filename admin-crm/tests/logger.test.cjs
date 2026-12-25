const test = require('node:test');
const assert = require('node:assert/strict');
const { logger, setCrashForwarder } = require('../.test-dist/utils/logger.js');

function collect() {
  const reports = [];
  setCrashForwarder(async report => { reports.push(report); return true; });
  return reports;
}

function captureConsole() {
  const calls = [];
  const original = { error: console.error, warn: console.warn, log: console.log };
  console.error = (...args) => calls.push({ level: 'error', args });
  console.warn = (...args) => calls.push({ level: 'warn', args });
  console.log = (...args) => calls.push({ level: 'log', args });
  return { calls, restore: () => Object.assign(console, original) };
}

test('an error is printed once and forwarded once, with the screen it happened on', async () => {
  const reports = collect();
  const { calls, restore } = captureConsole();
  try { logger.error(new Error('boom'), { screen: '/invoices' }); } finally { restore(); }

  assert.equal(calls.length, 1);
  assert.equal(calls[0].level, 'error');
  assert.equal(reports.length, 1);
  assert.equal(reports[0].message, 'boom');
  assert.equal(reports[0].screen, '/invoices');
  assert.match(reports[0].signature, /^Error \| boom/);
});

test('the error is reported even when the call site leads with a sentence', () => {
  const reports = collect();
  const { restore } = captureConsole();
  try { logger.error('Could not load invoices', new TypeError('x is not a function')); } finally { restore(); }

  assert.equal(reports.length, 1);
  assert.equal(reports[0].name, 'TypeError');
  assert.equal(reports[0].message, 'x is not a function');
});

test('a credential next to an error is redacted before it reaches the console', () => {
  collect();
  const { calls, restore } = captureConsole();
  try { logger.warn('login failed', { extra: { token: 'abc123', attempt: 2 } }); } finally { restore(); }
  const printed = JSON.stringify(calls[0].args);
  assert.doesNotMatch(printed, /abc123/);
  assert.match(printed, /\[redacted\]/);
  assert.match(printed, /attempt/);
});

test('with no forwarder installed, the console line still appears', () => {
  setCrashForwarder(null);
  const { calls, restore } = captureConsole();
  try { logger.error('quiet'); } finally { restore(); }
  assert.equal(calls.length, 1);
  setCrashForwarder(null);
});
