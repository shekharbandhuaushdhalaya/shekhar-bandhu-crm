const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const routes = [
  ['payments', 'PaymentsScreen'],
  ['doctors', 'DoctorsScreen'],
  ['sales-workspace', 'SalesWorkspaceScreen'],
  ['salescrm', 'SalesCrmScreen'],
  ['credit-notes', 'CreditNotesScreen'],
  ['profile', 'ProfileScreen'],
  ['rbac', 'RbacScreen'],
  ['orders', 'OrdersScreen'],
  ['grn', 'GrnScreen'],
  ['incoming-qc', 'IncomingQcScreen'],
  ['inventorydispatch', 'InventoryDispatchScreen'],
  ['gst-returns', 'GstReturnsScreen'],
];

test('large business workspaces are split behind lazy route boundaries', () => {
  for (const [route, screen] of routes) {
    const routeSource = fs.readFileSync(path.join(root, 'app', route + '.tsx'), 'utf8');
    const screenPath = path.join(root, 'screens', screen + '.tsx');
    expect(routeSource).toContain('lazy(() => import(\'../screens/' + screen + '\'))');
    expect(routeSource).toContain('<Suspense fallback={<RouteLoadingSkeleton />}>');
    expect(fs.existsSync(screenPath)).toBe(true);
  }
});
