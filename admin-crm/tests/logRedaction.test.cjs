const test = require('node:test');
const assert = require('node:assert/strict');
const { redact, redactText, REDACTED } = require('../.test-dist/utils/logRedaction.js');

test('a key that names a credential loses its value, whatever its case or shape', () => {
  const out = redact({ token: 'abc', Password: 'p', apiKey: 'k', nested: { refresh_token: 'r', keep: 1 } });
  assert.equal(out.token, REDACTED);
  assert.equal(out.Password, REDACTED);
  assert.equal(out.apiKey, REDACTED);
  assert.equal(out.nested.refresh_token, REDACTED);
  assert.equal(out.nested.keep, 1);
});

test('a bearer token inside a message is replaced, not the whole message', () => {
  assert.equal(redactText('GET failed with Bearer eyJhbGciOiJIUzI1NiJ9.payload'), `GET failed with Bearer ${REDACTED}`);
  assert.equal(redactText('no secret here'), 'no secret here');
});

test('a connection string keeps its scheme so the log still says what failed', () => {
  assert.equal(redactText('connect mongodb+srv://u:p@cluster/db failed'), `connect mongodb+srv://${REDACTED} failed`);
});

test('an Error keeps its name and message so the line is still readable', () => {
  const out = redact(new Error('boom with Bearer abc.def.ghi'));
  assert.equal(out.name, 'Error');
  assert.match(out.message, /\[redacted\]/);
});

test('depth is capped rather than trust in the caller', () => {
  const deep = { a: { b: { c: { d: { e: { f: 'x' } } } } } };
  assert.match(JSON.stringify(redact(deep)), /\[depth\]/);
});

test('an array is walked, not stringified whole', () => {
  assert.deepEqual(redact([{ token: 't' }, 'plain']), [{ token: REDACTED }, 'plain']);
});
