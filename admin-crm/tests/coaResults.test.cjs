const test = require('node:test');
const assert = require('node:assert/strict');

const { measured, verdict, resultCell, overallVerdict, NOT_TESTED } = require('../.test-dist/features/manufacturing/coaResults.js');

test('an unrecorded measurement prints as not tested, never as a number', () => {
  assert.equal(measured(null), NOT_TESTED);
  assert.equal(measured(undefined), NOT_TESTED);
  assert.equal(measured(''), NOT_TESTED);
  assert.equal(measured(4.2, '% w/w'), '4.2% w/w');
  assert.equal(measured(0, ' ppm'), '0 ppm', 'a recorded zero is a result');
});

test('a row is only PASS or FAIL when something was measured', () => {
  assert.equal(verdict(null, true), 'NOT TESTED', 'a passing section with no reading is not a pass');
  assert.equal(verdict(4.2, true), 'PASS');
  assert.equal(verdict(4.2, false), 'FAIL');
  assert.equal(verdict('Absent', false), 'FAIL');
});

test('the preview cell never pairs a verdict with a missing value', () => {
  assert.equal(resultCell(null, ' ppm', true), NOT_TESTED);
  assert.equal(resultCell(0.02, ' ppm', true), '0.02 ppm (PASS)');
  assert.equal(resultCell(0.02, ' ppm', false), '0.02 ppm (FAIL)');
});

test('the overall verdict never defaults to an approval', () => {
  assert.equal(overallVerdict(undefined, 'draft'), 'PENDING');
  assert.equal(overallVerdict(null, 'rejected'), 'REJECTED');
  assert.equal(overallVerdict('APPROVED', 'approved'), 'APPROVED');
});
