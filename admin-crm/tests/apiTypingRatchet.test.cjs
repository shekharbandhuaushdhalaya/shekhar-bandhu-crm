const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Typed API surface ratchet. The domains were split out of one 2,600-line module
// with ~210 untyped returns; each conversion is real work against a server route,
// so this only stops the number from growing. Lower it whenever a domain is typed.
const DOMAINS = path.join(__dirname, '..', 'utils', 'api');
const MAX_UNTYPED_RETURNS = 204;

function countUntyped() {
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.name.endsWith('.ts') ? [full] : [];
  });
  return walk(DOMAINS).reduce((total, file) => total + (fs.readFileSync(file, 'utf8').match(/Promise<any>/g) || []).length, 0);
}

test('the API surface does not grow more untyped returns', () => {
  const count = countUntyped();
  assert.ok(
    count <= MAX_UNTYPED_RETURNS,
    `Promise<any> grew from ${MAX_UNTYPED_RETURNS} to ${count}. Type the domain you added instead.`,
  );
});
