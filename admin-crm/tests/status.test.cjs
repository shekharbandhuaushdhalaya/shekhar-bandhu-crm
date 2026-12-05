const test = require('node:test');
const assert = require('node:assert/strict');
const { getStatusTone } = require('../.test-dist/utils/status.js');

test('maps completed operational states to success', () => {
  for (const status of ['delivered', 'completed', 'fulfilled', 'paid', 'posted', 'won', 'active', 'approved', 'released', 'converted']) {
    assert.equal(getStatusTone(status), 'success', status);
  }
});

test('maps in-progress and draft states to warning', () => {
  for (const status of ['processing', 'pending', 'draft', 'pending_approval']) {
    assert.equal(getStatusTone(status), 'warning', status);
  }
});

test('maps rejected and cancelled states to danger', () => {
  for (const status of ['cancelled', 'lost', 'rejected']) {
    assert.equal(getStatusTone(status), 'danger', status);
  }
});

test('normalizes whitespace and case and safely handles unknown states', () => {
  assert.equal(getStatusTone('  APPROVED  '), 'success');
  assert.equal(getStatusTone('in_transit'), 'primary');
  assert.equal(getStatusTone('open'), 'info');
  assert.equal(getStatusTone('unexpected-status'), 'neutral');
});
