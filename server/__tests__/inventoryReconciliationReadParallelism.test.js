'use strict';

const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(
  path.join(__dirname, '../utils/inventoryReconciliation.js'),
  'utf8'
);

describe('inventory reconciliation independent challan reads', () => {
  test('counts and fetches finalized challans concurrently with identical filters and bounds', () => {
    const block = source.match(/const \[checkedFinalizedChallans,\s+finalized\] = await Promise\.all\(\[[\s\S]*?\n\s{2}\]\);/);
    expect(block).not.toBeNull();
    expect(block[0]).toMatch(/Challan\.countDocuments\(challanFilter\)/);
    expect(block[0]).toMatch(/Challan\.find\(challanFilter\)/);
    expect(block[0]).toMatch(/\.select\('challanNo inventoryPostedAt'\)/);
    expect(block[0]).toMatch(/\.sort\(\{ _id: 1 \}\)/);
    expect(block[0]).toMatch(/\.limit\(safeLimit \+ 1\)/);
    expect(block[0]).toMatch(/\.lean\(\)/);
  });

  test('keeps ledger-reference lookup dependent on the fetched challan numbers', () => {
    expect(source).toMatch(/const references = finalized\.length\s*\? await StockLedger\.distinct\('reference',[\s\S]*?reference: \{ \$in: finalized\.map\(\(challan\) => challan\.challanNo\) \}/);
  });
});
