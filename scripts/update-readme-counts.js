#!/usr/bin/env node
/**
 * Keeps the test counts in README.md honest.
 *
 * The numbers are counted from the tree, never typed: a suite count in prose drifts the
 * first time somebody adds a test file, and a stale "317 suites" reads like a measurement.
 *
 *   node scripts/update-readme-counts.js          rewrite the block in README.md
 *   node scripts/update-readme-counts.js --check   fail if the block is stale
 *
 * Jest reports one suite per test file, so counting files is the suite count without
 * paying for a test run. The client runner is `node --test` over `tests/*.test.cjs`.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const README = path.join(ROOT, 'README.md');
const START = '<!-- test-counts:start -->';
const END = '<!-- test-counts:end -->';

function countFiles(dir, suffix) {
  if (!fs.existsSync(dir)) return 0;
  return fs.readdirSync(dir, { withFileTypes: true }).reduce((total, entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return total + countFiles(full, suffix);
    return total + (entry.name.endsWith(suffix) ? 1 : 0);
  }, 0);
}

function counts() {
  return {
    serverSuites: countFiles(path.join(ROOT, 'server', '__tests__'), '.test.js'),
    clientFiles: countFiles(path.join(ROOT, 'admin-crm', 'tests'), '.test.cjs'),
  };
}

function block(values) {
  return [
    START,
    `- Server: **${values.serverSuites}** jest suites (\`server/__tests__/**/*.test.js\`)`,
    `- Client: **${values.clientFiles}** test files (\`admin-crm/tests/*.test.cjs\`)`,
    END,
  ].join('\n');
}

function render(readme, values) {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`README.md is missing the ${START} / ${END} block`);
  }
  return readme.slice(0, start) + block(values) + readme.slice(end + END.length);
}

function main() {
  const values = counts();
  const readme = fs.readFileSync(README, 'utf8');
  const next = render(readme, values);
  if (process.argv.includes('--check')) {
    if (next !== readme) {
      console.error('README.md test counts are stale. Run: node scripts/update-readme-counts.js');
      process.exit(1);
    }
    console.log(`README test counts are current (${values.serverSuites} server suites, ${values.clientFiles} client test files).`);
    return;
  }
  if (next !== readme) fs.writeFileSync(README, next);
  console.log(`README test counts updated (${values.serverSuites} server suites, ${values.clientFiles} client test files).`);
}

if (require.main === module) main();

module.exports = { counts, render, block };
