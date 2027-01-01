#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Collections that grow with every transaction or visit. A find() on one of
// these without a window reads more rows as the firm ages.
const HOT_COLLECTIONS = [
  'Invoice', 'Payment', 'LedgerEntry', 'AuditLog', 'StockLedger', 'StockMovement',
  'MrVisit', 'MrDailyLog', 'MrExpense', 'Activity', 'Notification', 'Order',
  'Challan', 'Dispatch', 'Quotation', 'SalesReturn', 'PurchaseReturn',
];

const SERVER_ROOT = path.resolve(__dirname, '..');
const ROUTES_DIR = path.join(SERVER_ROOT, 'routes');

function listRouteFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listRouteFiles(full);
    return entry.name.endsWith('.js') ? [full] : [];
  });
}

function isBounded(statement) {
  return /\.limit\(|\.skip\(|unbounded-ok:/.test(statement);
}

// A handler that hands its rows to a service which reduces them has no `.reduce(`
// of its own, so the shape test above cannot see it. `totals-ok:` says so
// explicitly and keeps the site in the totals count.
function isTotalsMarked(statement) {
  return /totals-ok:/.test(statement);
}

// A handler that reduces, loops or sums the rows it read is a *totals* site:
// capping the read there would not shorten a list, it would change the answer.
// The test is handler-level, so it over-counts — a handler with both a list read
// and a total is filed under totals. That is the safe direction: a site filed as
// totals only asks for a reason before it is capped.
function isTotalsHandler(handler) {
  return /\.reduce\(|\.forEach\(|for \(const [\w$]+ of /.test(handler);
}

// `eachPage(cursor, onPage)` reads a keyset page at a time, so a cursor handed to it is bounded
// even though its own statement has no `.limit()`. The statement and the call are separate, so
// the link is the variable name the cursor was assigned to.
function isPaged(text, match) {
  const before = text.slice(Math.max(0, match.index - 160), match.index);
  if (/eachPage\(\s*(?:await\s+)?$/.test(before)) return true;
  const assigned = before.match(/(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:await\s+)?$/);
  if (!assigned) return false;
  return new RegExp(`eachPage\\(\\s*${assigned[1]}\\b`).test(text);
}

function handlerBounds(text) {
  const bounds = [];
  const re = /router\.(get|post|put|patch|delete)\(/g;
  let match;
  while ((match = re.exec(text)) !== null) bounds.push(match.index);
  return bounds;
}

function measure() {
  const counts = {};
  const buckets = { list: {}, totals: {} };
  const sites = [];
  for (const file of listRouteFiles(ROUTES_DIR)) {
    const text = fs.readFileSync(file, 'utf8');
    const bounds = handlerBounds(text);
    const rel = path.relative(SERVER_ROOT, file).split(path.sep).join('/');
    let count = 0;
    let listCount = 0;
    let totalsCount = 0;
    for (const name of HOT_COLLECTIONS) {
      const pattern = new RegExp(`\\b${name}\\.find\\(`, 'g');
      let match;
      while ((match = pattern.exec(text)) !== null) {
        const end = text.indexOf(';', match.index);
        const statement = text.slice(match.index, end === -1 ? match.index + 600 : end);
        // A marker on the line above covers chains broken across several lines.
        const lineStart = text.lastIndexOf('\n', match.index);
        const previousLine = text.slice(text.lastIndexOf('\n', lineStart - 1) + 1, lineStart);
        if (isBounded(statement) || isBounded(previousLine) || isPaged(text, match)) continue;
        count += 1;
        const handlerStart = bounds.filter(index => index < match.index).pop() ?? 0;
        const handlerEnd = bounds.find(index => index > match.index) ?? text.length;
        const totals = isTotalsMarked(statement) || isTotalsMarked(previousLine) ||
          isTotalsHandler(text.slice(handlerStart, handlerEnd));
        if (totals) totalsCount += 1;
        else listCount += 1;
        sites.push({
          file: rel,
          line: text.slice(0, match.index).split('\n').length,
          bucket: totals ? 'totals' : 'list',
          statement: statement.replace(/\s+/g, ' ').slice(0, 120),
        });
      }
    }
    if (count > 0) counts[rel] = count;
    if (listCount > 0) buckets.list[rel] = listCount;
    if (totalsCount > 0) buckets.totals[rel] = totalsCount;
  }
  return { counts, buckets, sites };
}

function summarise(bucket) {
  return Object.values(bucket).reduce((sum, n) => sum + n, 0);
}

if (require.main === module) {
  const { counts, buckets, sites } = measure();
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const list = summarise(buckets.list);
  const totals = summarise(buckets.totals);
  if (process.argv.includes('--write')) {
    const out = path.join(SERVER_ROOT, '__tests__', 'unboundedReadBaseline.json');
    fs.writeFileSync(out, JSON.stringify({
      list: { total: list, per: buckets.list },
      totals: { total: totals, per: buckets.totals },
    }, null, 2) + '\n');
    process.stdout.write(`Wrote ${list} list + ${totals} totals sites to ${out}\n`);
  } else {
    process.stdout.write(`Unbounded reads on hot collections: ${total} across ${Object.keys(counts).length} files\n`);
    process.stdout.write(`  returns a list, cap is the fix: ${list}\n`);
    process.stdout.write(`  computes a total, cap would be wrong: ${totals}\n`);
    for (const [file, n] of Object.entries(counts)) process.stdout.write(`  ${n}\t${file}\n`);
    if (process.argv.includes('--list')) {
      for (const site of sites.filter(entry => entry.bucket === 'list')) {
        process.stdout.write(`  [list] ${site.file}:${site.line}  ${site.statement}\n`);
      }
    }
  }
}

module.exports = { measure, summarise, isPaged, isTotalsHandler, isTotalsMarked, HOT_COLLECTIONS };
