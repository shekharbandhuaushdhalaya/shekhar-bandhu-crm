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

function measure() {
  const counts = {};
  for (const file of listRouteFiles(ROUTES_DIR)) {
    const text = fs.readFileSync(file, 'utf8');
    let count = 0;
    for (const name of HOT_COLLECTIONS) {
      const pattern = new RegExp(`\\b${name}\\.find\\(`, 'g');
      let match;
      while ((match = pattern.exec(text)) !== null) {
        const end = text.indexOf(';', match.index);
        const statement = text.slice(match.index, end === -1 ? match.index + 600 : end);
        // A marker on the line above covers chains broken across several lines.
        const lineStart = text.lastIndexOf('\n', match.index);
        const previousLine = text.slice(text.lastIndexOf('\n', lineStart - 1) + 1, lineStart);
        if (isBounded(statement) || isBounded(previousLine)) continue;
        count += 1;
      }
    }
    if (count > 0) counts[path.relative(SERVER_ROOT, file).split(path.sep).join('/')] = count;
  }
  return counts;
}

if (require.main === module) {
  const counts = measure();
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  if (process.argv.includes('--write')) {
    const out = path.join(SERVER_ROOT, '__tests__', 'unboundedReadBaseline.json');
    fs.writeFileSync(out, JSON.stringify(counts, null, 2) + '\n');
    process.stdout.write(`Wrote ${total} sites across ${Object.keys(counts).length} files to ${out}\n`);
  } else {
    process.stdout.write(`Unbounded reads on hot collections: ${total} across ${Object.keys(counts).length} files\n`);
    for (const [file, n] of Object.entries(counts)) process.stdout.write(`  ${n}\t${file}\n`);
  }
}

module.exports = { measure, HOT_COLLECTIONS };
