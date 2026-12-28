const test = require('node:test');
const assert = require('node:assert/strict');

const { render, textOf, React } = require('./renderHarness.cjs');

// `textOf` is the bridge between a rendered tree and an assertion, so what it does to markup is
// the thing under test here: an entity is decoded once, and a tag the first pass uncovers is
// stripped by the next one rather than left in the text a test reads.

test('an entity is decoded once, so escaped markup stays escaped', () => {
  assert.equal(textOf('&amp;lt;'), '&lt;');
  assert.equal(textOf('&lt;script&gt;'), '<script>');
  assert.equal(textOf('&amp;'), '&');
});

test('a tag a first pass uncovers is stripped by the next', () => {
  assert.equal(textOf('<p<b>name</b>'), 'name');
  assert.equal(textOf('<span>one</span><span>two</span>'), 'onetwo');
});

test('the entities the renderer emits come back as the characters they stand for', () => {
  assert.equal(textOf('12,50,000&nbsp;paid'), '12,50,000 paid');
  assert.equal(textOf('Shekhar&#x27;s &quot;shop&quot;'), 'Shekhar\'s "shop"');
});

test('rendered text reads as text, not as markup', () => {
  const html = render(React.createElement('span', null, 'A & B'));
  assert.equal(textOf(html), 'A & B');
});
