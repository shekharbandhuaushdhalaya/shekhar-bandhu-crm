const test = require('node:test');
const assert = require('node:assert/strict');
const { buildDecisionBody, reasonProblem } = require('../.test-dist/utils/approvalDecision.js');

const approve = { key: 'approve', label: 'Approve', method: 'PATCH', path: '/orders/1/approve' };
const reject = { key: 'reject', label: 'Reject', method: 'PATCH', path: '/orders/1/reject', reasonField: 'reason', minReasonLength: 10 };
const supplierReject = {
  key: 'reject', label: 'Reject', method: 'PATCH', path: '/purchase-orders/supplier-returns/1/approve',
  fixedBody: { decision: 'rejected' }, reasonField: 'rejectionReason', mirrorReasonTo: 'reviewNotes', minReasonLength: 10
};

test('actions without a reason field send an empty body', () => {
  assert.deepEqual(buildDecisionBody(approve, ''), {});
  assert.equal(reasonProblem(approve, ''), null);
});

test('rejections require the minimum reason length after trimming', () => {
  assert.match(reasonProblem(reject, '   short  '), /at least 10/);
  assert.throws(() => buildDecisionBody(reject, 'too short'), /at least 10/);
  assert.deepEqual(buildDecisionBody(reject, '  Pricing is not agreed  '), { reason: 'Pricing is not agreed' });
});

test('supplier return rejection sends the decision and mirrors the reason', () => {
  assert.deepEqual(buildDecisionBody(supplierReject, 'Goods were already accepted'), {
    decision: 'rejected',
    rejectionReason: 'Goods were already accepted',
    reviewNotes: 'Goods were already accepted'
  });
});

test('fixed body is not mutated between calls', () => {
  buildDecisionBody(supplierReject, 'Goods were already accepted');
  assert.deepEqual(supplierReject.fixedBody, { decision: 'rejected' });
});
