const test = require('node:test');
const assert = require('node:assert');
const { adviceAgrees, financialYearLabel, groupLinesByVendor, netOfTds, roundMoney, runActions, shiftFinancialYear } = require('../.test-dist/features/payments/runs/paymentRunView.js');

const viewer = { userId: 'u1', canApprove: true, canCreate: true };

test('a draft can be approved by somebody else, and cancelled', () => {
  const actions = runActions({ status: 'draft', createdByUserId: 'u2' }, viewer);
  assert.deepEqual(actions.map(action => action.kind), ['approve', 'cancel']);
  assert.ok(actions.every(action => action.enabled));
});

test('the maker cannot approve their own run, and the screen says why', () => {
  const [approve] = runActions({ status: 'draft', createdByUserId: 'u1' }, viewer);
  assert.equal(approve.kind, 'approve');
  assert.equal(approve.enabled, false);
  assert.match(approve.reason, /second person/);
});

test('missing permission disables the control with the permission named', () => {
  const approver = runActions({ status: 'draft', createdByUserId: 'u2' }, { userId: 'u1', canApprove: false, canCreate: false });
  assert.equal(approver.find(action => action.kind === 'approve').reason, 'Needs payment:approve');
  assert.equal(approver.find(action => action.kind === 'cancel').reason, 'Needs payment:create');
});

test('an approved run offers post and cancel, never a second approval', () => {
  const kinds = runActions({ status: 'approved', createdByUserId: 'u1' }, viewer).map(action => action.kind);
  assert.deepEqual(kinds, ['post', 'cancel']);
});

test('paid and cancelled runs are read-only', () => {
  assert.deepEqual(runActions({ status: 'posted' }, viewer), []);
  assert.deepEqual(runActions({ status: 'cancelled' }, viewer), []);
});

test('vendor groups are summed to the paisa and sorted largest first', () => {
  const groups = groupLinesByVendor([
    { invoiceId: 'a', vendorId: 'v1', vendorName: 'Kiran Pharma', amount: 100.1, overdueDays: 0 },
    { invoiceId: 'b', vendorId: 'v2', vendorName: 'Asha Distributors', amount: 900, overdueDays: 4 },
    { invoiceId: 'c', vendorId: 'v1', vendorName: 'Kiran Pharma', amount: 0.2, overdueDays: 1 },
  ]);
  assert.deepEqual(groups.map(group => [group.vendorName, group.amount, group.invoices]), [
    ['Asha Distributors', 900, 1],
    ['Kiran Pharma', 100.3, 2],
  ]);
});

test('a run without vendor ids still groups by name, and bad amounts count as zero', () => {
  const groups = groupLinesByVendor([
    { invoiceId: 'a', vendorName: '', amount: 50, overdueDays: 0 },
    { invoiceId: 'b', vendorName: 'Orphan Supply', amount: Number.NaN, overdueDays: 0 },
  ]);
  assert.equal(groups.length, 2);
  assert.equal(roundMoney('12.345'), 12.35);
  assert.equal(roundMoney(undefined), 0);
});

test('advice that does not add up to the run total is refused', () => {
  const base = { runNo: 'PR-1', status: 'approved', asOfDate: '2026-10-01', dueOnOrBefore: '2026-10-15', mode: 'regular', approvedByName: '', totals: { amount: 1000, invoices: 2, vendors: 2 } };
  assert.equal(adviceAgrees({ ...base, vendors: [{ vendorName: 'A', amount: 600, lines: [] }, { vendorName: 'B', amount: 400, lines: [] }] }), true);
  assert.equal(adviceAgrees({ ...base, vendors: [{ vendorName: 'A', amount: 600, lines: [] }] }), false);
  assert.equal(adviceAgrees({ ...base, totals: { amount: 1000.005, invoices: 2, vendors: 2 }, vendors: [{ vendorName: 'A', amount: 1000, lines: [] }] }), true);
});

test('the TDS schedule opens on the firm’s financial year, and steps one year at a time', () => {
  assert.equal(financialYearLabel(new Date(2026, 0, 15)), '2025-26');
  assert.equal(financialYearLabel(new Date(2026, 3, 1)), '2026-27');
  assert.equal(financialYearLabel(new Date(2026, 11, 31)), '2026-27');
  assert.equal(shiftFinancialYear('2025-26', -1), '2024-25');
  assert.equal(shiftFinancialYear('2025-26', 1), '2026-27');
  assert.equal(shiftFinancialYear('1999-00', 1), '2000-01');
});

test('the net a vendor is paid is the gross less what was withheld, and never negative', () => {
  assert.equal(netOfTds(60000, 600), 59400);
  assert.equal(netOfTds(60000), 60000);
  assert.equal(netOfTds(1000, 1000), 0);
  assert.equal(netOfTds(1000, 1200), 0);
  assert.equal(netOfTds(1000.005, 0.005), 1000);
});
