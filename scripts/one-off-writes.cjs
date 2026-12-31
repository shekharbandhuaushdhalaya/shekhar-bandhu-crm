#!/usr/bin/env node
/**
 * Lists every place a stock quantity is written outside a receipt document, and names the
 * record the write leaves behind.
 *
 *   node scripts/one-off-writes.cjs            print the table
 *   node scripts/one-off-writes.cjs --check    fail if the set changed
 *   node scripts/one-off-writes.cjs --write    rewrite scripts/one-off-writes-baseline.json
 *
 * The scan is a ratchet, not a proof. It finds the two mutators the code has: the lot write
 * (`InventoryEntry.*`) and the cache write (`applyProductStockDelta`). A *record* is the
 * nearest document write in the same file — a StockLedger row, an audit line, a Challan, a
 * GRN, a Recall or a Decision. A reviewer confirms each row; the check only stops the set
 * from changing without somebody looking at it.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SERVER = path.join(ROOT, 'server');
const BASELINE = path.join(__dirname, 'one-off-writes-baseline.json');
const SCAN_DIRS = ['routes', 'services'];
const SKIP_FILES = new Set(['services/demoDataset.js', 'services/productStockService.js']);

const MUTATORS = [
  { name: 'applyProductStockDelta', pattern: /applyProductStockDelta\s*\(/g },
  {
    name: 'InventoryEntry',
    pattern: /InventoryEntry\.(create|insertMany|updateOne|updateMany|findOneAndUpdate|deleteOne|deleteMany)\s*\(/g,
  },
];

// A document write is what makes the stock move auditable. The first marker a file contains
// is reported next to the site.
const RECORDS = [
  { name: 'StockLedger', pattern: /StockLedger\.(create|insertMany)\s*\(/ },
  { name: 'audit log', pattern: /logAction\s*\(/ },
  { name: 'DecisionLog', pattern: /DecisionLog\.(create|insertMany)\s*\(/ },
  { name: 'Challan', pattern: /Challan\.(create|insertMany|findById)/ },
  { name: 'GRN', pattern: /Grn\.(create|insertMany)/ },
  { name: 'Recall', pattern: /Recall\.(create|insertMany)/ },
  { name: 'BatchProduction', pattern: /BatchProduction\.(create|insertMany|findById|findOne)/ },
];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.js') && !entry.name.includes('.test.')) out.push(full);
  }
  return out;
}

function relative(file) {
  return path.relative(ROOT, file).split(path.sep).join('/');
}

function lineAt(source, index) {
  return source.slice(0, index).split('\n').length;
}

function scan() {
  const sites = [];
  for (const dir of SCAN_DIRS) {
    for (const file of walk(path.join(SERVER, dir))) {
      const rel = relative(file);
      const inner = rel.replace(/^server\//, '');
      if (SKIP_FILES.has(inner) || rel.includes('__tests__')) continue;
      const source = fs.readFileSync(file, 'utf8');
      const record = RECORDS.find(candidate => candidate.pattern.test(source));
      for (const mutator of MUTATORS) {
        mutator.pattern.lastIndex = 0;
        let match;
        let ordinal = 0;
        while ((match = mutator.pattern.exec(source)) !== null) {
          ordinal += 1;
          sites.push({
            site: `${rel}:${lineAt(source, match.index)}`,
            file: rel,
            ordinal,
            call: mutator.name,
            record: record ? record.name : 'NONE',
          });
        }
      }
    }
  }
  return sites.sort((a, b) => a.site.localeCompare(b.site));
}

// Keyed on file, call and which call it is — not on the line. A line above a write moves
// whenever anyone edits the file, and a ratchet that fires on that teaches people to rewrite
// the baseline without reading it.
function key(site) {
  return `${site.file}|${site.call}#${site.ordinal}|${site.record}`;
}

function main() {
  const sites = scan();
  const missing = sites.filter(site => site.record === 'NONE');

  if (process.argv.includes('--write')) {
    fs.writeFileSync(BASELINE, `${JSON.stringify(sites, null, 2)}\n`);
    console.log(`one-off-writes: wrote ${sites.length} sites to ${relative(BASELINE)}`);
    return;
  }

  if (process.argv.includes('--check')) {
    const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
    const expected = new Set(baseline.map(key));
    const actual = new Set(sites.map(key));
    const added = [...actual].filter(k => !expected.has(k));
    const removed = [...expected].filter(k => !actual.has(k));
    if (added.length) {
      console.error('New stock writes with no baseline entry:');
      for (const k of added) console.error(`  + ${k.replace(/\|/g, '  ')}`);
    }
    if (removed.length) {
      console.error('Stock writes that left the tree; lower the baseline in the same commit:');
      for (const k of removed) console.error(`  - ${k.replace(/\|/g, '  ')}`);
    }
    const unrecorded = sites.filter(site => site.record === 'NONE');
    if (unrecorded.length) {
      console.error('Stock writes that leave no document record:');
      for (const site of unrecorded) console.error(`  ! ${site.site} ${site.call}`);
    }
    if (added.length || removed.length || unrecorded.length) process.exit(1);
    console.log(`one-off-writes: ${sites.length} stock writes, every one leaves a record.`);
    return;
  }

  console.log(`| Site | Mutator | Record |`);
  console.log(`| --- | --- | --- |`);
  for (const site of sites) console.log(`| \`${site.site}\` | \`${site.call}\` | ${site.record} |`);
  console.log(`\n${sites.length} stock writes; ${missing.length} leave no record.`);
}

if (require.main === module) main();
module.exports = { scan };
