#!/usr/bin/env node
/**
 * Counts the route files that still parse `req.query` by hand.
 *
 * The number that matters is per file, not in total: a ratchet that only watched the total would
 * let one file gain a parse while another loses one. `server/__tests__/queryInputScan.test.js`
 * fails when a file grows past what `server/__tests__/queryInputBaseline.json` records, and when a
 * file that is not recorded starts parsing at all.
 *
 *   node scripts/scan-query-input.js            # print the table
 *   node scripts/scan-query-input.js --write    # re-record the baseline
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const ROUTES = path.join(ROOT, 'server', 'routes');
const BASELINE = path.join(ROOT, 'server', '__tests__', 'queryInputBaseline.json');

const PATTERNS = {
  // The number a page or limit becomes when it is parsed in place.
  pageLimit: /\breq\.query\.(?:page|limit)\b/g,
  // Any numeric parse straight off the query.
  numeric: /(?:parseInt|parseFloat|Number)\s*\(\s*req\.query\./g,
  // A date taken from the query without a shared reader.
  date: /new Date\s*\(\s*req\.query\./g,
  // A search term read under any of the names routes have used for it.
  search: /\breq\.query\.(?:search|q|query|term|searchText)\b/g,
};

function routeFiles(dir = ROUTES) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

function scan() {
  const files = {};
  for (const absolute of routeFiles()) {
    const relative = path.relative(ROOT, absolute).split(path.sep).join('/');
    const source = fs.readFileSync(absolute, 'utf8');
    const counts = Object.fromEntries(
      Object.entries(PATTERNS).map(([key, pattern]) => [key, (source.match(pattern) || []).length])
    );
    if (Object.values(counts).some(count => count > 0)) files[relative] = counts;
  }
  return files;
}

function totals(files) {
  return Object.values(files).reduce(
    (sum, counts) => Object.fromEntries(
      Object.keys(PATTERNS).map(key => [key, sum[key] + (counts[key] || 0)])
    ),
    Object.fromEntries(Object.keys(PATTERNS).map(key => [key, 0]))
  );
}

const args = process.argv.slice(2);

if (args.includes('--write')) {
  const files = scan();
  fs.writeFileSync(BASELINE, `${JSON.stringify({ generated: new Date().toISOString().slice(0, 10), files }, null, 2)}\n`);
  console.log(`recorded ${Object.keys(files).length} files, ${JSON.stringify(totals(files))}`);
} else {
  const files = scan();
  const rows = Object.entries(files).sort(([, a], [, b]) => b.pageLimit - a.pageLimit);
  for (const [file, counts] of rows) {
    console.log(`${file}: ${Object.entries(counts).filter(([, n]) => n).map(([k, n]) => `${k}=${n}`).join(' ')}`);
  }
  console.log(`files: ${rows.length}, totals: ${JSON.stringify(totals(files))}`);
}

module.exports = { scan, totals, PATTERNS, BASELINE };
