const test = require('node:test');
const assert = require('node:assert');
const { creditBlockMessage, isCreditBlock } = require('../.test-dist/utils/creditBlock.js');
const { label } = require('../.test-dist/constants/creditControl.js');

test('only the credit block code counts as one', () => {
  assert.equal(isCreditBlock({ code: 'CREDIT_BLOCKED' }), true);
  assert.equal(isCreditBlock({ code: 'ORDER_NOT_FULFILLABLE' }), false);
  assert.equal(isCreditBlock(null), false);
  assert.equal(isCreditBlock(new Error('plain')), false);
});

test('the reasons the server gave are read out in order under one heading', () => {
  const message = creditBlockMessage({
    code: 'CREDIT_BLOCKED',
    message: 'Kashi owes money',
    reasons: [
      { code: 'CREDIT_LIMIT_EXCEEDED', message: 'Kashi owes ₹9,000 of a ₹10,000 limit.' },
      { code: 'LICENCE_EXPIRED', message: 'The drug licence expired on 2026-01-01.' },
    ],
  }, 'fallback');
  assert.equal(message, `${label('blockedTitle')}: Kashi owes ₹9,000 of a ₹10,000 limit. The drug licence expired on 2026-01-01.`);
});

test('a block without reasons still names the problem', () => {
  assert.equal(
    creditBlockMessage({ code: 'CREDIT_BLOCKED', message: 'This party is on hold.' }, 'fallback'),
    `${label('blockedTitle')}: This party is on hold.`,
  );
});

test('an unrelated failure keeps its own message and is not dressed up as a block', () => {
  assert.equal(creditBlockMessage({ code: 'VALIDATION_FAILED', message: 'Quantity is required' }, 'fallback'), 'Quantity is required');
  assert.equal(creditBlockMessage(null, 'fallback'), 'fallback');
  assert.equal(creditBlockMessage({}, 'fallback'), 'fallback');
});

test('every label has both languages and neither is empty', () => {
  const { creditControlLabels } = require('../.test-dist/constants/creditControl.js');
  for (const [key, value] of Object.entries(creditControlLabels)) {
    assert.ok(value.en.trim().length > 0, `${key} needs English text`);
    assert.ok(value.hi.trim().length > 0, `${key} needs Hindi text`);
  }
});
