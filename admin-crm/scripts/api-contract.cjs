#!/usr/bin/env node
/**
 * Cross-package API contract check.
 *
 * The client's `utils/api/domains/*.ts` modules build request paths; the server mounts routers
 * under `/api`. Nothing else compares the two, so a renamed route or a typo'd path only shows up
 * as a runtime 404 in one dialog, for one user. This script builds both sides and reports the
 * client calls that no server route answers.
 */
const fs = require('node:fs');
const path = require('node:path');

const CLIENT_ROOT = path.join(__dirname, '..');
const SERVER_ROOT = path.join(CLIENT_ROOT, '..', 'server');
const API_DIR = path.join(CLIENT_ROOT, 'utils', 'api');
const APP_FILE = path.join(SERVER_ROOT, 'src', 'app.js');
const ROUTES_DIR = path.join(SERVER_ROOT, 'routes');

function walkFiles(dir, filter) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, filter));
    else if (filter(full)) out.push(full);
  }
  return out;
}

/** The text between the parentheses of the call whose `(` sits at `openIndex`. */
function balancedArgs(source, openIndex) {
  let depth = 0;
  for (let index = openIndex; index < source.length; index += 1) {
    const char = source[index];
    if (char === '(') depth += 1;
    else if (char === ')') {
      depth -= 1;
      if (depth === 0) return source.slice(openIndex + 1, index);
    }
  }
  return source.slice(openIndex + 1);
}

/** Every `<callee>(...)` call in a file, with balanced argument text. */
function* calls(source, callee) {
  const pattern = new RegExp(`${callee.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\(`, 'g');
  for (const match of source.matchAll(pattern)) {
    yield { args: balancedArgs(source, match.index + match[0].length - 1), index: match.index };
  }
}

function resolveRequire(fromFile, request) {
  const base = path.resolve(path.dirname(fromFile), request);
  for (const candidate of [base, `${base}.js`, path.join(base, 'index.js')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Identifiers in `file` that resolve to a router under `routes/`. */
function requiredRouters(file) {
  const source = fs.readFileSync(file, 'utf8');
  const found = new Map();
  for (const match of source.matchAll(/const\s+(?:\{([^}]*)\}|(\w+))\s*=\s*require\(\s*'([^']+)'\s*\)/g)) {
    const [, destructured, plain, request] = match;
    const target = resolveRequire(file, request);
    if (!target || !target.startsWith(ROUTES_DIR + path.sep)) continue;
    if (plain) found.set(plain, target);
    for (const part of (destructured ?? '').split(',')) {
      const [name, alias] = part.split(':').map(piece => piece.trim());
      const binding = alias || name;
      if (binding) found.set(binding, target);
    }
  }
  return found;
}

/** Every route the server answers, as { method, path } with `:param` segments and the `/api` prefix. */
function collectServerRoutes() {
  const routes = [];
  const visited = new Set();

  function walk(file, prefix) {
    const key = `${file}@${prefix}`;
    if (visited.has(key)) return;
    visited.add(key);

    const source = fs.readFileSync(file, 'utf8');
    const routers = requiredRouters(file);

    for (const verb of ['get', 'post', 'put', 'patch', 'delete']) {
      for (const { args } of calls(source, `router.${verb}`)) {
        const routePath = /^\s*'([^']*)'/.exec(args)?.[1];
        if (routePath === undefined) continue;
        routes.push({ method: verb.toUpperCase(), path: `${prefix}${routePath}`.replace(/\/+$/, '') || '/' });
      }
    }

    for (const { args } of calls(source, 'router.use')) {
      const inline = /require\(\s*'([^']+)'\s*\)/.exec(args);
      if (inline) {
        const target = resolveRequire(file, inline[1]);
        if (target) walk(target, prefix);
        continue;
      }
      const mountPath = /^\s*'([^']*)'/.exec(args)?.[1];
      if (mountPath === undefined) continue;
      for (const [, identifier] of args.matchAll(/\b([A-Za-z_]\w*)\b/g)) {
        const target = routers.get(identifier);
        if (target) walk(target, `${prefix}${mountPath}`.replace(/\/+$/, ''));
      }
    }
  }

  const appSource = fs.readFileSync(APP_FILE, 'utf8');
  const appRouters = requiredRouters(APP_FILE);
  for (const { args } of calls(appSource, 'app.use')) {
    const mountPath = /^\s*'([^']*)'/.exec(args)?.[1];
    if (mountPath === undefined) continue;
    for (const [, identifier] of args.matchAll(/\b([A-Za-z_]\w*)\b/g)) {
      const target = appRouters.get(identifier);
      if (target) walk(target, mountPath.replace(/\/+$/, ''));
    }
  }

  return routes;
}

/**
 * `/challans/${id}?x=1` -> `/challans/:param`
 *
 * Interpolations nest braces (`${rangeQuery(from, to, { limit })}`) and may be a whole query helper,
 * so this scans rather than matching a pattern.
 */
function normaliseClientPath(rawPath) {
  let out = '';
  for (let index = 0; index < rawPath.length; index += 1) {
    const char = rawPath[index];
    if (char === '?') break;
    if (char === '$' && rawPath[index + 1] === '{') {
      let depth = 1;
      let end = index + 2;
      for (; end < rawPath.length && depth > 0; end += 1) {
        if (rawPath[end] === '{') depth += 1;
        else if (rawPath[end] === '}') depth -= 1;
      }
      const expression = rawPath.slice(index + 2, end - 1).trim();
      const previous = out.slice(-1);
      const encodesSegment = /^encodeURI(?:Component)?\(/.test(expression);
      const isQueryHelper =
        !encodesSegment && (/\S\(/.test(expression) || (previous !== '/' && !/^['"`]/.test(expression)));
      out += isQueryHelper ? '' : ':param';
      index = end - 1;
      continue;
    }
    out += char;
  }
  return out.replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
}

/** Every request the client makes, as { method, path, file, line }. */
function collectClientCalls() {
  const found = [];
  for (const file of walkFiles(API_DIR, candidate => candidate.endsWith('.ts'))) {
    const source = fs.readFileSync(file, 'utf8');
    for (const callee of ['this.request', 'this.requestJson']) {
      for (const { args, index } of calls(source, callee)) {
        const template = /^\s*`\$\{API_BASE\}([^`]*)`/.exec(args);
        if (!template) continue;
        found.push({
          method: /method:\s*['"]([A-Z]+)['"]/.exec(args)?.[1] ?? 'GET',
          path: normaliseClientPath(template[1]),
          file: path.relative(CLIENT_ROOT, file),
          line: source.slice(0, index).split('\n').length,
          raw: template[1],
        });
      }
    }
  }
  return found;
}

function segments(value) {
  return value.split('/').filter(Boolean);
}

// The client's API_BASE already ends in `/api`, so the mounted prefix is not part of its paths.
function routeAnswers(route, call) {
  if (route.method !== call.method) return false;
  const routePath = route.path.replace(/^\/api(?=\/|$)/, '') || '/';
  const routeParts = segments(routePath);
  const callParts = segments(call.path);
  if (routeParts.length !== callParts.length) return false;
  // A client placeholder must meet a server placeholder. Letting it match a literal instead would
  // make `/customers/${id}` look answered by `/customers/export-csv`, which is how a 404 hides.
  return routeParts.every((part, index) => part.startsWith(':') || part === callParts[index]);
}

/**
 * A path whose first segment is an interpolation is built from a variable (`${action.path}`,
 * `/${route}/${id}/documents`), so no static route table can answer it.
 */
function isDynamic(call) {
  return segments(call.path)[0]?.startsWith(':') || call.path === '/';
}

// A client placeholder that is answered by a fixed set of literals the server serves separately.
// Keyed `METHOD /path`; each entry states why the literal set is the contract.
const LITERAL_UNION_ALLOWLIST = {
  // Placeholders normalise to `:param`, so the key is the normalised path.
  'GET /gst/:param': 'view is the union gstr1|gstr3b, served as GET /gst/gstr1 and GET /gst/gstr3b',
};

function check() {
  const routes = collectServerRoutes();
  const calls = collectClientCalls();
  const unmatched = calls.filter(call => {
    if (isDynamic(call)) return false;
    if (routes.some(route => routeAnswers(route, call))) return false;
    const literals = routes.filter(route => route.method === call.method && routePartsMatchLiterals(route, call));
    return literals.length === 0 || !(`${call.method} ${call.path}` in LITERAL_UNION_ALLOWLIST);
  });
  return { routes, calls, unmatched, dynamic: calls.filter(isDynamic) };
}

/** Same shape and length as `call`, with every client placeholder satisfied by a literal. */
function routePartsMatchLiterals(route, call) {
  const routePath = route.path.replace(/^\/api(?=\/|$)/, '') || '/';
  const routeParts = segments(routePath);
  const callParts = segments(call.path);
  if (routeParts.length !== callParts.length) return false;
  return routeParts.every(
    (part, index) => part.startsWith(':') || callParts[index].startsWith(':') || part === callParts[index]
  );
}

if (require.main === module) {
  const { routes, calls, unmatched, dynamic } = check();
  console.log(`server routes: ${routes.length}`);
  console.log(`client calls:  ${calls.length}`);
  console.log(`dynamic:       ${dynamic.length} (built from a variable, not checkable)`);
  console.log(`unmatched:     ${unmatched.length}`);
  for (const call of unmatched) {
    console.log(`  ${call.method} ${call.path}  <- ${call.file}:${call.line}  (${call.raw})`);
  }
  process.exitCode = unmatched.length > 0 ? 1 : 0;
}

module.exports = {
  check,
  collectServerRoutes,
  collectClientCalls,
  normaliseClientPath,
  isDynamic,
  routeAnswers,
};
