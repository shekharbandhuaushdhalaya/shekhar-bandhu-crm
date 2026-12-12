const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const routes = ["audit","campaigns","compliance","credit-notes","doctors","grn","gst-returns","incoming-qc","inventories","inventorydispatch","manufacturing","medicalreps","orders","payments","profile","rbac","reports","sales-workspace","salescrm"];

test('large workspaces load their production screens behind lazy route boundaries', () => {
  for (const route of routes) {
    const routePath = path.join(root, 'app', route, 'index.tsx');
    const screenPath = path.join(root, 'screens', 'integrated', 'RouteScreen_' + route + '.tsx');
    assert.equal(fs.existsSync(routePath), true, route + ' route must exist');
    assert.equal(fs.existsSync(screenPath), true, route + ' screen module must exist');
    const routeSource = fs.readFileSync(routePath, 'utf8');
    assert.match(routeSource, /lazy\(\(\) => import\('\.\.\/\.\.\/screens\/integrated\/RouteScreen_/ , route + ' must lazy-load its screen');
    assert.match(routeSource, /<Suspense fallback=\{<RouteLoadingSkeleton \/>\}>/, route + ' must show the shared route loading skeleton');
  }
});
