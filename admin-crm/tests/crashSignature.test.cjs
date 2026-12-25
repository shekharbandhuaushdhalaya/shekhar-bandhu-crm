const test = require('node:test');
const assert = require('node:assert/strict');
const { signatureOf } = require('../.test-dist/utils/crashSignature.js');

test('the same failure in the same screen has the same signature', () => {
  const a = signatureOf({ name: 'TypeError', message: 'x is not a function', stack: 'TypeError: x\n  at Foo (a.tsx:1:1)', screen: '/doctors' });
  const b = signatureOf({ name: 'TypeError', message: 'x is not a function', stack: 'TypeError: x\n  at Foo (a.tsx:9:9)', screen: '/doctors' });
  assert.equal(a, b);
});

test('the same failure in another screen is another signature', () => {
  const one = signatureOf({ name: 'TypeError', message: 'x', screen: '/doctors' });
  const two = signatureOf({ name: 'TypeError', message: 'x', screen: '/invoices' });
  assert.notEqual(one, two);
});

test('a different message is a different bug even from the same frame', () => {
  const one = signatureOf({ name: 'Error', message: 'missing firm', stack: 'at Foo (a.tsx:1:1)' });
  const two = signatureOf({ name: 'Error', message: 'missing batch', stack: 'at Foo (a.tsx:1:1)' });
  assert.notEqual(one, two);
});

test('a report with nothing but a message still produces a signature', () => {
  assert.equal(signatureOf({ message: 'boom' }), 'Error | boom');
});

test('a very long message cannot make the signature unbounded', () => {
  assert.ok(signatureOf({ message: 'x'.repeat(500) }).length <= 400);
});
