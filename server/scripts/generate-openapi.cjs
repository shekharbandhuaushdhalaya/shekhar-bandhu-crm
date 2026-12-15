#!/usr/bin/env node
// Builds docs/openapi.json from the routers themselves: the mount table in
// src/app.js supplies the path prefix, each router file supplies its methods and
// the permission its route requires. A hand-written spec drifts the moment a
// route is added, so the spec is generated and a test fails when it is stale.
//
//   node scripts/generate-openapi.cjs          write docs/openapi.json
//   node scripts/generate-openapi.cjs --check  exit 1 when the file is stale
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SERVER = path.join(ROOT, 'src', 'app.js');
const OUTPUT = path.join(ROOT, 'docs', 'openapi.json');

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function resolveModule(relative) {
  for (const candidate of [`${relative}.js`, `${relative}/index.js`]) {
    if (fs.existsSync(path.join(ROOT, candidate))) return candidate;
  }
  return null;
}

function mountTable() {
  const source = read(SERVER);
  const variables = new Map();
  for (const match of source.matchAll(/const\s+(\w+)\s*=\s*require\(['"]\.\.?\/(routes\/[^'"]+)['"]\)/g)) {
    variables.set(match[1], match[2]);
  }
  const mounts = [];
  for (const match of source.matchAll(/app\.use\(\s*['"]([^'"]+)['"][^)]*?,\s*(\w+)\s*\)/g)) {
    const resolved = variables.has(match[2]) ? resolveModule(variables.get(match[2])) : null;
    if (resolved) mounts.push({ prefix: match[1], file: resolved });
  }
  return mounts;
}

function permissionFor(source, index) {
  // The permission sits in the middleware chain that follows the route
  // registration, before the handler body opens.
  const window = source.slice(index, index + 300).split('=>')[0];
  const match = window.match(/authorize\(\s*['"]([^'"]+)['"]/);
  return match ? match[1] : null;
}

function summaryBefore(source, index) {
  const lineStart = source.lastIndexOf('\n', index);
  const before = source.slice(Math.max(0, source.lastIndexOf('\n', lineStart - 1)), lineStart).trim();
  if (!before.startsWith('//')) return null;
  return before.replace(/^\/\/\s*/, '').replace(/^[A-Z]+\s+\/[^\s]*\s*[—-]\s*/, '').trim() || null;
}

function routesIn(file) {
  const source = read(path.join(ROOT, file));
  const routes = [];
  const pattern = new RegExp(`router\\.(${METHODS.join('|')})\\(\\s*(['"\`])([^'"\`]+)\\2`, 'g');
  for (const match of source.matchAll(pattern)) {
    routes.push({
      method: match[1],
      routePath: match[3],
      permission: permissionFor(source, match.index),
      summary: summaryBefore(source, match.index),
    });
  }
  return routes;
}

function build() {
  const paths = {};
  const tags = new Set();
  for (const { prefix, file } of mountTable()) {
    const tag = prefix.replace(/^\/api\/?/, '').split('/')[0] || 'root';
    tags.add(tag);
    for (const route of routesIn(file)) {
      const base = prefix.replace(/^\/api/, '');
      const full = (base + (route.routePath === '/' ? '' : route.routePath)).replace(/\/+$/, '') || '/';
      paths[full] = paths[full] || {};
      const operation = {
        tags: [tag],
        summary: route.summary || `${route.method.toUpperCase()} ${full}`,
        responses: { 200: { description: 'OK' } },
      };
      if (route.permission) operation['x-permission'] = route.permission;
      paths[full][route.method] = operation;
    }
  }

  const sorted = {};
  for (const key of Object.keys(paths).sort()) {
    sorted[key] = {};
    for (const method of METHODS) if (paths[key][method]) sorted[key][method] = paths[key][method];
  }

  return {
    openapi: '3.0.3',
    info: {
      title: 'Shekhar Bandhu Aushadhalaya CRM & Manufacturing API',
      version: '1.0.0',
      description: 'Production B2B CRM, AYUSH Schedule T GMP Manufacturing, Inventory & Finance REST API. Generated from the routers by scripts/generate-openapi.cjs.',
    },
    servers: [{ url: '/api' }],
    tags: [...tags].sort().map(name => ({ name })),
    paths: sorted,
  };
}

function serialise(spec) {
  return `${JSON.stringify(spec, null, 2)}\n`;
}

module.exports = { build, serialise, OUTPUT };

if (require.main === module) {
  const next = serialise(build());
  const current = fs.existsSync(OUTPUT) ? read(OUTPUT) : '';
  if (process.argv.includes('--check')) {
    if (next !== current) {
      console.error('docs/openapi.json is stale. Run: node scripts/generate-openapi.cjs');
      process.exit(1);
    }
    console.log('docs/openapi.json is current');
  } else {
    fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
    fs.writeFileSync(OUTPUT, next);
    const count = Object.values(build().paths).reduce((sum, methods) => sum + Object.keys(methods).length, 0);
    console.log(`wrote ${path.relative(ROOT, OUTPUT)}: ${count} operations`);
  }
}
