const fs = require('node:fs');
const path = require('node:path');
const { getAllPermissions } = require('../utils/permissions');

const ROOT = path.join(__dirname, '..');
// Enforcement lives in the request path. Scripts and seeds hold role bundles, which are
// grants rather than checks, so they would read as a false positive.
const SOURCE_DIRS = ['routes', 'middleware', 'services', 'utils', 'src'];

// Permissions no server code reads. Each entry is a to-do with a reason, not a verdict:
// the list may only shrink, and a new entry needs its reason written beside it.
const NOT_ENFORCED_SERVER_SIDE = new Set();

function serverSource() {
  const walk = current => fs.readdirSync(current, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(current, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.js$/.test(entry.name) ? [full] : [];
  });
  return SOURCE_DIRS
    .map(dir => path.join(ROOT, dir))
    .filter(dir => fs.existsSync(dir))
    .flatMap(walk)
    .filter(file => !file.endsWith(path.join('utils', 'permissions.js')))
    .map(file => fs.readFileSync(file, 'utf8'))
    .join('\n');
}

test('every catalogued permission is read somewhere in the request path', () => {
  const haystack = serverSource();
  const unenforced = getAllPermissions().filter(permission => !haystack.includes(`'${permission}'`));
  expect(unenforced).toEqual([]);
});

test('the allowlist holds no permission the server already reads', () => {
  const haystack = serverSource();
  const stale = [...NOT_ENFORCED_SERVER_SIDE].filter(permission => haystack.includes(`'${permission}'`));
  expect(stale).toEqual([]);
});
