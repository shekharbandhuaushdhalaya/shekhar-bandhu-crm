const fs = require('node:fs');
const path = require('node:path');

// Ratchet for request-body validation. Many mutation routes still rely on
// hand-rolled checks with domain-specific error codes, so this does not demand
// zod everywhere. It does stop the number from growing: a new mutation route
// must either call validate(schema) or be added to the allowlist below.
const ROUTES_DIR = path.join(__dirname, '..', 'routes');

// Measured on the current tree. Lower it whenever routes are converted; never raise it.
const MAX_UNVALIDATED_MUTATIONS = 226;

// Endpoints that intentionally take no body (actions, state transitions) and
// therefore have nothing to validate.
const BODYLESS_ALLOWED = new Set(['submit', 'approve', 'reject', 'complete', 'cancel', 'revoke', 'dispatch', 'receive', 'convert-to-invoice']);

function listRouteFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listRouteFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

function statements(text) {
  const pattern = /router\.(post|put|patch|delete)\s*\(/g;
  const found = [];
  let match;
  while ((match = pattern.exec(text)) !== null) {
    let index = match.index + match[0].length;
    let depth = 1;
    while (index < text.length && depth > 0) {
      if (text[index] === '(') depth += 1;
      else if (text[index] === ')') depth -= 1;
      index += 1;
    }
    found.push({ verb: match[1], statement: text.slice(match.index, index) });
  }
  return found;
}

function unvalidatedMutations() {
  const offenders = [];
  for (const file of listRouteFiles(ROUTES_DIR)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const { verb, statement } of statements(text)) {
      // Retired compatibility endpoints answer 410 and never read the body.
      if (/\bretired\b|status\(410\)/.test(statement)) continue;
      if (/\bvalidate\(/.test(statement)) continue;
      const routePath = (statement.match(/['"`]([^'"`]*)['"`]/) || [])[1] || '';
      const lastSegment = routePath.split('/').filter(Boolean).pop() || '';
      if (BODYLESS_ALLOWED.has(lastSegment)) continue;
      const line = text.slice(0, text.indexOf(statement)).split('\n').length;
      offenders.push(`${path.relative(ROUTES_DIR, file)}:${line} ${verb.toUpperCase()} ${routePath}`);
    }
  }
  return offenders;
}

test('no new mutation route skips request-body validation', () => {
  const offenders = unvalidatedMutations();
  expect(offenders.length).toBeLessThanOrEqual(MAX_UNVALIDATED_MUTATIONS);
  if (offenders.length > MAX_UNVALIDATED_MUTATIONS) {
    throw new Error(
      `Unvalidated mutation routes grew from ${MAX_UNVALIDATED_MUTATIONS} to ${offenders.length}.\n` +
      'Add validate(schema) to the new route, or record why it takes no body.\n' +
      offenders.slice(-10).join('\n'),
    );
  }
});
