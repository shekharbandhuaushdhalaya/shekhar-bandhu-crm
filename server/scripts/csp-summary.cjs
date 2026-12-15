#!/usr/bin/env node
/**
 * Prints the Content-Security-Policy the product actually serves, directive by
 * directive, and checks that the three hosts that serve it still agree.
 *
 * The parity test in __tests__/cspHeaderParity.test.js asserts the same thing;
 * this script exists so a person can read the policy without running Jest, and so
 * "what does report-only allow right now" has an answer that is one command away.
 */
const fs = require('fs');
const path = require('path');

const serverRoot = path.join(__dirname, '..');
const repoRoot = path.join(serverRoot, '..');
const CSP = require(path.join(serverRoot, 'src/cspPolicy'));

const vercelPath = path.join(repoRoot, 'admin-crm/vercel.json');
const nginxPath = path.join(repoRoot, 'admin-crm/nginx.conf');

const header = CSP.headerValue();
const directives = Object.entries(CSP.DIRECTIVES).map(([name, values]) => ({
  name: CSP.kebab(name),
  values: [].concat(values).filter(Boolean),
}));

console.log('Content-Security-Policy-Report-Only\n');
for (const { name, values } of directives) {
  console.log(`  ${name.padEnd(28)} ${values.length ? values.join(' ') : "(empty)"}`);
}
console.log(`\nheader value (${header.length} bytes)\n  ${header}\n`);
console.log(`reports go to ${CSP.REPORT_URI} as the "${CSP.REPORT_TO}" group\n`);

const hosts = [];
if (fs.existsSync(vercelPath)) {
  const vercel = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
  const values = vercel.headers
    .flatMap(block => block.headers)
    .filter(h => h.key === 'Content-Security-Policy-Report-Only')
    .map(h => h.value);
  hosts.push({ host: 'vercel', values });
}
if (fs.existsSync(nginxPath)) {
  const nginx = fs.readFileSync(nginxPath, 'utf8');
  const values = [...nginx.matchAll(/add_header Content-Security-Policy-Report-Only "([^"]+)"/g)].map(m => m[1]);
  hosts.push({ host: 'nginx', values });
}

let drifted = 0;
for (const { host, values } of hosts) {
  if (values.length === 0) {
    console.log(`  ${host}: does not declare the header`);
    drifted += 1;
    continue;
  }
  const distinct = new Set(values);
  if (distinct.size > 1) {
    console.log(`  ${host}: declares ${distinct.size} different policies across its locations`);
    drifted += 1;
  }
  for (const value of distinct) {
    if (value !== header) {
      console.log(`  ${host}: drifted from src/cspPolicy.js`);
      drifted += 1;
    }
  }
  if (distinct.size === 1 && [...distinct][0] === header) console.log(`  ${host}: matches (${values.length} declaration(s))`);
}

if (drifted > 0) {
  console.error(`\n${drifted} host(s) disagree with src/cspPolicy.js.`);
  process.exit(1);
}
console.log('\nAll hosts serve the same policy.');
