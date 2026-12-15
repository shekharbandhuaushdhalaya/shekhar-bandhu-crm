const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const { getAllPermissions } = require(path.join(ROOT, '../server/utils/permissions.js'));

// Permissions the client never checks. Two kinds live here: ones only the server
// can enforce (a finalize step with no button of its own) and ones a screen
// should gate but does not yet. The list is therefore a to-do, not a verdict:
// it may only shrink, and a new entry needs a reason in the review.
const UNREFERENCED = [
  // The accounts screens (trial balance, P&L, journal) land in the next phase; the
  // server enforces these today, the client does not gate on them yet.
  'accounting:manage', 'accounting:post', 'accounting:view',
  'campaign:analytics', 'campaign:create', 'campaign:delete', 'campaign:edit', 'campaign:publish',
  'cash:access',
  'challan:create', 'challan:delete', 'challan:edit', 'challan:finalize',
  'commission:approve', 'commission:manage', 'commission:view',
  'contact:edit',
  'customer:edit',
  'dispatch:create', 'dispatch:delete', 'dispatch:edit',
  'inventory:create', 'inventory:delete',
  'invoice:edit', 'invoice:finalize', 'invoice:markPaid',
  'manufacturing:audit', 'manufacturing:correctReleased', 'manufacturing:create',
  'manufacturing:delete', 'manufacturing:release', 'manufacturing:verify',
  'mr:expenses', 'mr:manageHierarchy',
  'order:approve', 'order:cancel', 'order:edit', 'order:fulfill',
  'pricing:delete', 'pricing:edit',
  'product:edit', 'product:viewPricing',
  'quality:create',
  'quotation:edit',
  'salesreturn:create', 'salesreturn:post', 'salesreturn:reverse',
  'settings:view',
  'stockmovement:create', 'stockmovement:delete', 'stockmovement:edit',
  'task:create', 'task:delete', 'task:edit', 'task:view',
  'user:create', 'user:delete', 'user:edit', 'user:view',
];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') walk(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function referencedPermissions() {
  const files = ['app', 'features', 'components', 'utils', 'constants']
    .flatMap(dir => walk(path.join(ROOT, dir)))
    // The generated catalogue names every permission; it is not a usage site.
    .filter(file => !file.endsWith('permissionKeys.ts'));
  const used = new Set();
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/'([a-z]+:[a-zA-Z]+)'/g)) used.add(match[1]);
  }
  return used;
}

test('a permission the client stops checking is removed from the unreferenced list', () => {
  const used = referencedPermissions();
  const stale = UNREFERENCED.filter(key => used.has(key));
  assert.deepEqual(stale, [], `now gated in the client, drop from UNREFERENCED:\n${stale.join('\n')}`);
});

test('the unreferenced permission list only shrinks', () => {
  const used = referencedPermissions();
  const catalogue = getAllPermissions();
  const unreferenced = catalogue.filter(key => !used.has(key));
  const added = unreferenced.filter(key => !UNREFERENCED.includes(key));
  assert.deepEqual(added, [], `new permission with no client check - gate it or list it:\n${added.join('\n')}`);
});

test('every listed permission still exists in the server catalogue', () => {
  const catalogue = new Set(getAllPermissions());
  const unknown = UNREFERENCED.filter(key => !catalogue.has(key));
  assert.deepEqual(unknown, [], `not in the catalogue:\n${unknown.join('\n')}`);
});
