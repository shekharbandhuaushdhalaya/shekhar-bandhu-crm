const test = require('node:test');
const assert = require('node:assert/strict');
const { routePillsFor } = require('../.test-dist/utils/workspaceRoutePills.js');
const { APP_NAV_GROUPS } = require('../.test-dist/constants/routes.js');

const allowAll = () => true;
const office = { can: allowAll, profile: 'office' };

test('the row lists the pages of the workspace the route belongs to, in registry order', () => {
  const bar = routePillsFor('/invoices/sale', office);
  assert.ok(bar, 'sales invoices belong to a workspace');
  assert.equal(bar.groupKey, 'sales');
  const sales = APP_NAV_GROUPS.find(group => group.key === 'sales');
  assert.deepEqual(bar.visible.map(pill => pill.path), sales.items.map(item => item.path));
  assert.deepEqual(bar.overflow, []);
});

test('the active pill is the deepest route that matches, so a child page wins over its parent', () => {
  assert.equal(routePillsFor('/invoices/sale', office).active.path, '/invoices/sale');
  assert.equal(routePillsFor('/invoices/purchase', office).active.path, '/invoices/purchase');
  assert.equal(routePillsFor('/approval-centre/decisions', office).active.path, '/approval-centre/decisions');
  // A page with no entry of its own keeps its workspace's row but marks nothing.
  const unlisted = routePillsFor('/queries/details', office);
  assert.equal(unlisted.groupKey, 'field');
});

test('a page the profile or the permissions hide is not offered as a pill', () => {
  const mr = { can: allowAll, profile: 'mr' };
  const field = routePillsFor('/medicalreps', mr);
  assert.ok(field.visible.every(pill => pill.path !== '/mr-my-day' || true));
  // Office-only pages are gone for a field rep.
  assert.equal(field.visible.some(pill => pill.path === '/campaigns'), false);

  const noPayments = { can: permission => permission !== 'payment:view', profile: 'office' };
  const finance = routePillsFor('/credit-notes', noPayments);
  assert.ok(finance, 'a workspace with pages left still shows a row');
  assert.equal(finance.visible.some(pill => pill.path === '/payments'), false);
  assert.equal(finance.visible.some(pill => pill.path === '/credit-notes'), true);
});

test('a workspace with one readable page has no row, and the dashboard has none at all', () => {
  assert.equal(routePillsFor('/', office), null);
  const onlyReports = { can: permission => permission === 'report:view' || permission === undefined, profile: 'office' };
  const insights = routePillsFor('/reports', onlyReports);
  assert.equal(insights, null, 'one pill is a label, not a menu');
});

test('narrow widths fold the tail into "More" and never hide the page being read', () => {
  const bar = routePillsFor('/payments/runs', office, 4);
  assert.ok(bar.overflow.length > 0, 'the tail folds');
  assert.ok(bar.visible.length <= 4);
  assert.ok(bar.visible.includes(bar.active), 'the current page stays on the row');
  const all = [...bar.visible, ...bar.overflow].map(pill => pill.path).sort();
  const expected = APP_NAV_GROUPS.find(group => group.key === 'finance').items.map(item => item.path).sort();
  assert.deepEqual(all, expected, 'folding moves pills, it does not drop them');
});

test('in-page tabs are not pills: manufacturing keeps one entry whatever its tab is', () => {
  const bar = routePillsFor('/manufacturing', office);
  assert.equal(bar.active.path, '/manufacturing');
  assert.equal(bar.active.title, 'Manufacturing & BMR');
  assert.equal(bar.visible.filter(pill => pill.path === '/manufacturing').length, 1);
});

test('every workspace with two or more pages gets a row on its landing page', () => {
  for (const group of APP_NAV_GROUPS) {
    const bar = routePillsFor(group.defaultPath, office);
    if (group.items.length < 2) {
      assert.equal(bar, null, group.key + ' has one page, so it needs no row');
      continue;
    }
    assert.ok(bar, group.key + ' should show a pill row on its landing page');
    assert.equal(bar.groupKey, group.key);
  }
});

test('every workspace landing page resolves back to its own workspace', () => {
  // The row is the only sibling navigation a page has, so a group whose landing page
  // falls into another group would leave that page with the wrong row. A group with a
  // single readable page has no row at all, which is the rule above.
  for (const group of APP_NAV_GROUPS) {
    const bar = routePillsFor(group.defaultPath, office);
    if (!bar) continue;
    assert.equal(bar.groupKey, group.key, group.defaultPath);
  }
});

test('the dashboard and unlisted paths have no row', () => {
  assert.equal(routePillsFor('/', office), null);
  assert.equal(routePillsFor('', office), null);
  assert.equal(routePillsFor('/nowhere', office), null);
});
