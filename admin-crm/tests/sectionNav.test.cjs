const test = require('node:test');
const assert = require('node:assert/strict');
const { findNavigationGroup, APP_NAV_GROUPS } = require('../.test-dist/constants/routes.js');

test('a page resolves to the workspace that lists it', () => {
  assert.equal(findNavigationGroup('/invoices/sale').key, 'sales');
  assert.equal(findNavigationGroup('/invoices/purchase').key, 'purchasing');
  assert.equal(findNavigationGroup('/compliance/sms-templates').key, 'inventory');
  assert.equal(findNavigationGroup('/tasks').key, 'tasks');
});

test('the deepest listing wins when two workspaces share a prefix', () => {
  assert.equal(findNavigationGroup('/approval-centre/policies').key, 'approvals');
  assert.equal(findNavigationGroup('/compliance/sms-templates').key, 'inventory');
});

test('detail paths and trailing slashes stay in their workspace', () => {
  assert.equal(findNavigationGroup('/invoices/sale/64f0c1').key, 'sales');
  assert.equal(findNavigationGroup('/payments/runs/').key, 'finance');
});

test('the dashboard and unlisted paths have no workspace', () => {
  assert.equal(findNavigationGroup('/'), undefined);
  assert.equal(findNavigationGroup(''), undefined);
  assert.equal(findNavigationGroup('/nowhere'), undefined);
});

test('every workspace landing page resolves back to that workspace', () => {
  for (const group of APP_NAV_GROUPS) {
    assert.equal(findNavigationGroup(group.defaultPath)?.key, group.key, group.defaultPath);
  }
});
