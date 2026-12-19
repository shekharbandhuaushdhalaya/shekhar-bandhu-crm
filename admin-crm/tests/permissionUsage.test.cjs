const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const { getAllPermissions } = require(path.join(ROOT, '../server/utils/permissions.js'));

// Permissions the client never checks fall into two buckets, and mixing them was
// the source of a bad audit: a permission with no client control at all is not a
// gap, while a permission whose control is rendered but ungated is.
//
// ENDPOINT_ONLY: enforced by a route no screen reaches (read-only archives,
// workflows owned by another client, admin-only maintenance endpoints).
const ENDPOINT_ONLY = [
  'challan:edit', 'commission:approve', 'commission:manage', 'commission:view',
  'manufacturing:audit', 'manufacturing:correctReleased', 'pricing:delete',
  // Retired: these three guard routes that answer 410, so there is no control to gate.
  'stockmovement:create', 'stockmovement:delete', 'stockmovement:edit',
];

// NOT_YET_GATED: a screen renders the control but does not check the permission.
// This is the to-do list. It may only shrink, and a new entry needs a reason.
const NOT_YET_GATED = [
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
  const files = ['app', 'features', 'screens', 'components', 'utils', 'constants']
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

const LISTED = [...ENDPOINT_ONLY, ...NOT_YET_GATED];

test('a permission the client stops checking is removed from the unenforced lists', () => {
  const used = referencedPermissions();
  const stale = LISTED.filter(key => used.has(key));
  assert.deepEqual(stale, [], `now gated in the client, drop from ENDPOINT_ONLY / NOT_YET_GATED:\n${stale.join('\n')}`);
});

test('every catalogue permission the client does not check is accounted for', () => {
  const used = referencedPermissions();
  const unaccounted = getAllPermissions()
    .filter(key => !used.has(key) && !LISTED.includes(key));
  assert.deepEqual(unaccounted, [], `new permission with no client check - gate it or list it:\n${unaccounted.join('\n')}`);
});

test('a permission is listed in exactly one bucket', () => {
  const overlap = ENDPOINT_ONLY.filter(key => NOT_YET_GATED.includes(key));
  assert.deepEqual(overlap, [], `listed twice:\n${overlap.join('\n')}`);
});

test('every listed permission still exists in the server catalogue', () => {
  const catalogue = new Set(getAllPermissions());
  const unknown = LISTED.filter(key => !catalogue.has(key));
  assert.deepEqual(unknown, [], `not in the catalogue:\n${unknown.join('\n')}`);
});
