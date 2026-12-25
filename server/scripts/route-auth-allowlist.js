#!/usr/bin/env node
// Writes __tests__/routeAuthAllowlist.json: every registration whose middleware
// chain carries no permission guard, with the reason it is allowed to. The test
// fails on a registration that is missing from this file, and on an entry that
// has since gained a guard, so the list can only be argued down.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const ROUTES = path.join(ROOT, 'routes');
const OUT = path.join(ROOT, '__tests__', 'routeAuthAllowlist.json');

// Middleware that decides *who* may call a route. Presence in the chain is what
// this scan can prove; anything else needs an entry below.
const GUARDS = [
  'authorize', 'authorizeAny', 'authenticateToken', 'authenticateJWT',
  'authenticatePortalCustomer', 'publicTenant', 'requireFirmAdmin', 'requireAdmin',
  'requireRole', 'requireScope', 'requireOwner', 'requireMrScope',
  'requireMrOrganizationScope', 'verifySignature', 'validateSignature'
];
const GUARD_RE = new RegExp(`\\b(${GUARDS.join('|')})\\b`);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

function reason(file, method, routePath) {
  if (routePath.includes('/webhook')) {
    return 'signature-verified webhook: the handler checks the HMAC over req.rawBody before acting';
  }
  if (routePath === '/public/track/:query') {
    return 'retired endpoint: answers 410 for every caller';
  }
  if (file.startsWith('routes/public/') || routePath.startsWith('/public')) {
    return 'public surface: tenant-scoped by publicTenant, no staff identity involved';
  }
  if (file.startsWith('routes/auth/')) {
    return 'pre-session credential route: issuing or refreshing the token is the point of the request';
  }
  if (file === 'routes/system/notifications.js') {
    return 'per-recipient read: identity comes from authenticateJWT at the mount and the query is scoped to the caller';
  }
  if (file === 'routes/system/feedback.js') {
    return 'per-user report: identity comes from authenticateJWT at the mount, reads and writes are scoped to the caller, and the admin paths check req.user.role inside the handler';
  }
  if (routePath === '/my-permissions') {
    return 'self-service: returns the caller\'s own permission set, nothing else';
  }
  if (file === 'routes/system/workspaceSummary.js') {
    return 'handler-level: each queue is gated by getRolePermissions inside the handler';
  }
  if (file === 'routes/system/swaggerDoc.js') {
    return 'documentation: the OpenAPI document is public by design';
  }
  if (file === 'routes/marketing/social.js') {
    return 'OAuth callback: the provider redirects the browser here without our token';
  }
  if (file === 'routes/security/cspReport.js') {
    return 'browser telemetry: CSP reports carry no credentials, are rate limited, and the handler stores nothing from the request';
  }
  if (file === 'routes/security/clientErrors.js') {
    return 'crash telemetry: a crashed screen may have no token, so the route is unauthenticated, rate limited, capped at 16 kB, and stores nothing from the request beyond fixed, truncated fields';
  }
  if (routePath === '/verify-gstin') {
    return 'authenticated utility: mounted behind authenticateJWT, reads no tenant data';
  }
  throw new Error(`No reason recorded for ${method} ${routePath} in ${file}. Add one to scripts/route-auth-allowlist.js.`);
}

function scan() {
  const allow = {};
  for (const full of walk(ROUTES)) {
    const src = fs.readFileSync(full, 'utf8');
    const file = path.relative(ROOT, full).split(path.sep).join('/');
    const fileWide = (src.match(/router\.use\([^)]*\)/g) || []).some(line => GUARD_RE.test(line));
    if (fileWide) continue;
    const re = /router\.(get|post|put|patch|delete)\(\s*(['"`])([^'"`]*)\2\s*,/g;
    let m;
    while ((m = re.exec(src))) {
      const rest = src.slice(re.lastIndex);
      const handler = rest.search(/(async\s*)?\(?\s*(req|_req)\b/);
      const chain = handler === -1 ? rest.slice(0, 200) : rest.slice(0, handler);
      if (GUARD_RE.test(chain)) continue;
      const method = m[1].toUpperCase();
      allow[`${file}#${method} ${m[3]}`] = reason(file, method, m[3]);
    }
  }
  return allow;
}

module.exports = { scan, GUARDS };

if (require.main === module) {
  const allow = scan();
  fs.writeFileSync(OUT, `${JSON.stringify(allow, null, 2)}\n`);
  console.log(`wrote ${OUT} with ${Object.keys(allow).length} entries`);
}
