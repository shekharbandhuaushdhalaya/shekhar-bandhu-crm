const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(
  path.join(__dirname, '../app/inventory-reconciliation/index.tsx'),
  'utf8'
);

test('inventory reconciliation uses shared metric tiles for its integrity summary', () => {
  assert.match(source, /import \{[^}]*MetricTile[^}]*\} from ['"](?:\.\.\/)+components\/WorkspacePrimitives['"]/);
  for (const label of ['Product variances', 'Raw-material variances', 'Unlinked Challans', 'Ledger rows checked']) {
    assert.ok(source.includes(label), `missing summary metric: ${label}`);
  }
});

test('inventory reconciliation metrics are derived from the report, not hard-coded', () => {
  assert.match(source, /report\?\.discrepancies\?\.length/);
  assert.match(source, /report\?\.rawMaterialDiscrepancies\?\.length/);
  assert.match(source, /report\?\.orphanPostedChallans\?\.length/);
  assert.match(source, /report\?\.checkedLedgerRows/);
  assert.match(source, /report\?\.checkedInventorySlots/);
});

test('inventory reconciliation remains read-only and refreshable', () => {
  assert.match(source, /No records are repaired automatically/);
  assert.match(source, /onRefresh=\{load\}/);
  assert.match(source, /api\.getInventoryReconciliation\(\{ limit: 500 \}\)/);
});
