#!/usr/bin/env node
/**
 * Measures what the render tests actually execute, and fails below the floors in
 * `coverage-floors.json`.
 *
 *   npm run test:ui:coverage            # report, then exit 1 if any tier is under its floor
 *   npm run test:ui:coverage -- --report-only
 *
 * The measurement is Node's own V8 coverage (`NODE_V8_COVERAGE`), because the suite is
 * `node:test` over a `tsc` build rather than Jest, and a second instrumentation layer would be a
 * second thing to keep working. Only modules compiled into `.test-dist/` are counted: those are
 * exactly the modules some test imports, so a 0% row means "imported but never exercised" rather
 * than "not in the suite".
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const FLOORS = path.join(ROOT, 'coverage-floors.json');

function readFloors(file = FLOORS) {
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  const tiers = (parsed.tiers || []).map((tier) => ({ ...tier, matcher: new RegExp(tier.match) }));
  if (tiers.length === 0) throw new Error('coverage-floors.json has no tiers');
  return tiers;
}

/**
 * V8 reports nested ranges: the outer range is the whole function, inner ranges narrow it. Painting
 * from the widest to the narrowest leaves each byte with the count of the smallest range holding
 * it, which is what "was this line executed" means.
 */
function paintRanges(ranges, size) {
  const ordered = [...ranges].sort((a, b) => (b.end - b.start) - (a.end - a.start));
  const paint = new Array(size).fill(null);
  for (const range of ordered) {
    const value = range.count > 0 ? 1 : 0;
    for (let i = range.start; i < Math.min(range.end, size); i += 1) paint[i] = value;
  }
  return paint;
}

function summarise(reports) {
  const byFile = new Map();
  for (const report of reports) {
    for (const script of report.result || []) {
      const marker = '.test-dist/';
      const url = script.url || '';
      if (!url.includes(marker)) continue;
      const file = url.slice(url.indexOf(marker) + marker.length);
      const ranges = [];
      for (const fn of script.functions || []) {
        for (const range of fn.ranges || []) {
          ranges.push({ start: range.startOffset, end: range.endOffset, count: range.count });
        }
      }
      if (ranges.length === 0) continue;
      const size = Math.max(...ranges.map((range) => range.end));
      const paint = paintRanges(ranges, size);
      const covered = paint.filter((value) => value === 1).length;
      const total = paint.filter((value) => value !== null).length;
      const current = byFile.get(file) || { covered: 0, total: 0 };
      byFile.set(file, { covered: current.covered + covered, total: current.total + total });
    }
  }
  return [...byFile.entries()]
    .map(([file, { covered, total }]) => ({ file, covered, total, percent: total === 0 ? 0 : (100 * covered) / total }))
    .sort((a, b) => b.total - a.total);
}

function verdict({ files, tiers }) {
  const rows = tiers.map((tier) => {
    const matched = files.filter((entry) => tier.matcher.test(entry.file));
    const covered = matched.reduce((sum, entry) => sum + entry.covered, 0);
    const total = matched.reduce((sum, entry) => sum + entry.total, 0);
    const percent = total === 0 ? 0 : (100 * covered) / total;
    return {
      name: tier.name,
      percent,
      floor: tier.floor,
      files: matched.length,
      ok: total > 0 && percent >= tier.floor,
    };
  });
  return { ok: rows.every((row) => row.ok) && rows.every((row) => row.files > 0), rows };
}

function collect({ cwd = ROOT } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'client-coverage-'));
  const run = spawnSync(process.execPath, [path.join(cwd, 'scripts', 'test-frontend.cjs')], {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, NODE_V8_COVERAGE: dir },
  });
  if (run.status !== 0) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw new Error(`the test run failed (exit ${run.status}); coverage is meaningless without it`);
  }
  const reports = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')));
  fs.rmSync(dir, { recursive: true, force: true });
  if (reports.length === 0) throw new Error('no coverage reports were written; NODE_V8_COVERAGE did not take');
  return reports;
}

module.exports = { collect, paintRanges, readFloors, summarise, verdict };

if (require.main === module) {
  try {
    const argv = process.argv.slice(2);
    const files = summarise(collect());
    const tiers = readFloors();
    const result = verdict({ files, tiers });
    if (argv.includes('--json')) {
      console.log(JSON.stringify({ ...result, files }, null, 2));
    } else {
      const thinnest = [...files].sort((a, b) => a.percent - b.percent).slice(0, 5);
      console.log(`\nClient coverage of the ${files.length} modules the tests import (byte coverage):\n`);
      for (const row of result.rows) {
        console.log(`  ${row.ok ? 'ok  ' : 'LOW '} ${row.percent.toFixed(1).padStart(5)}%  floor ${String(row.floor).padStart(3)}%  ${row.name} (${row.files} files)`);
      }
      console.log('\n  Thinnest modules:');
      for (const entry of thinnest) console.log(`    ${entry.percent.toFixed(1).padStart(5)}%  ${entry.file}`);
    }
    if (result.ok || argv.includes('--report-only')) {
      console.log('\nclient coverage: floors met');
      process.exit(0);
    }
    console.error('\nclient coverage: a tier is below its floor in coverage-floors.json');
    process.exit(1);
  } catch (error) {
    console.error(`client coverage: ${error.message}`);
    process.exit(1);
  }
}
