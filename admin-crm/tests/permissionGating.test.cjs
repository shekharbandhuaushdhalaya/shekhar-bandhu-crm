const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (relativePath) => fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');

// A control that renders without its permission is a 403 the user discovers by tapping. Each
// test below pins three things together: the client checks a permission, the client calls the
// route that needs it, and the server route really asks for that permission.

test('cancelling an order is gated on order:cancel and uses the dedicated route', () => {
  const drawer = read('features/orders/OrderDetailDrawer.tsx');
  assert.match(drawer, /perm\.can\('order:cancel'\)/, 'the drawer must check order:cancel');
  assert.match(drawer, /onCancelOrder/, 'the drawer must offer the cancel action it gates');

  const screen = read('screens/integrated/RouteScreen_orders.tsx');
  assert.match(screen, /api\.cancelOrder\(/, 'the confirm must call the cancel endpoint');
  assert.match(screen, /destructive: true/, 'cancelling is destructive and must say so');

  const domain = read('utils/api/domains/crm.ts');
  assert.match(domain, /orders\/\$\{id\}\/cancel/, 'the client must call PATCH /orders/:id/cancel');
  assert.match(
    read('../server/routes/sales/orders.js'),
    /router\.patch\('\/:id\/cancel', authorize\('order:cancel'\)/,
    'the route the control calls must require order:cancel',
  );
});

test('deleting a task is gated on task:delete and uses the delete route', () => {
  const screen = read('features/tasks/TasksScreen.tsx');
  assert.match(screen, /can\('task:delete'\)/, 'the task list must check task:delete');
  assert.match(screen, /api\.deleteTask\(/, 'the gated control must call deleteTask');
  assert.match(screen, /destructive: true/, 'deleting is destructive and must say so');

  assert.match(
    read('../server/routes/crm/tasks.js'),
    /router\.delete\('\/:id', authorize\('task:delete'\)/,
    'the route the control calls must require task:delete',
  );
});

test('a stage is verified only by someone who did not perform it, gated on manufacturing:verify', () => {
  const tab = read('features/manufacturing/components/BatchProductionsTab.tsx');
  assert.match(tab, /canVerifyStage/, 'the stage log must accept the permission flag');
  assert.match(tab, /performedBy/, 'the performer must be excluded, because the server rejects self-verification');
  assert.match(tab, /verifiedByName/, 'a verified stage must show who signed it');

  const content = read('features/manufacturing/components/ManufacturingTabContent.tsx');
  assert.match(content, /can\('manufacturing:verify'\)/, 'the permission flag must come from the catalogue');
  assert.match(content, /user\?\.id/, 'the performer check needs the signed-in user');

  assert.match(
    read('utils/api/domains/manufacturing.ts'),
    /batch-productions\/\$\{id\}\/stage\/\$\{stageIndex\}\/verify/,
    'the client must call the stage verify route',
  );
  assert.match(
    read('../server/routes/manufacturing/batchProductions/lifecycle.js'),
    /router\.patch\('\/:id\/stage\/:stageIndex\/verify', authorize\('manufacturing:verify'\)/,
    'the route the control calls must require manufacturing:verify',
  );
});

test('a cancelled order cannot be reached through the status endpoint', () => {
  const orders = read('../server/routes/sales/orders.js');
  assert.match(orders, /USE_CANCEL_ENDPOINT/, 'the status route must keep refusing cancellation');
  assert.doesNotMatch(
    read('screens/integrated/RouteScreen_orders.tsx'),
    /updateOrderStatus\([^)]*'cancelled'/,
    'no screen may cancel through the status route',
  );
});
