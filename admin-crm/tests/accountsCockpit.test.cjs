const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (relativePath) => fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');

test('each ageing bracket drills the list down and can be cleared again', () => {
  const source = read('app/ageing/index.tsx');
  assert.match(source, /setBucket\(selected \? null : option\.key\)/);
  assert.match(source, /getReceivableAgeing\(page, 50, from, to, bucket \|\| undefined\)/);
  assert.match(source, /Clear the ageing bracket filter/);
});

test('the ageing breakdown hands off to the customer statement instead of re-implementing it', () => {
  const source = read('app/ageing/index.tsx');
  assert.match(source, /import CustomerLedgerModal/);
  assert.match(source, /cust\.partyId \? \(/);
  assert.match(source, /setStatementCustomer\(\{ _id: String\(cust\.partyId\)/);
});

test('the GST screen shows the filing queue and opens the period the operator picks', () => {
  const source = read('screens/integrated/RouteScreen_gst-returns.tsx');
  assert.match(source, /api\.getGstFilingQueue\(6\)/);
  assert.match(source, /setMonth\(Number\(row\.period\.slice\(5, 7\)\)\)/);
  assert.match(source, /setView\(row\.returnType\)/);
  assert.match(source, /Past due/);
  assert.match(source, /Extensions and quarterly QRMP schedules are not tracked/);
  assert.match(source, /void reloadAll\(\);/);
});

test('the ageing bucket reaches the server so the summary stays complete', () => {
  const client = read('utils/api/domains/finance.ts');
  assert.match(client, /if \(bucket\) params\.set\('bucket', bucket\)/);
  const route = fs.readFileSync(path.join(__dirname, '..', '..', 'server', 'services', 'invoiceAgingService.js'), 'utf8');
  assert.match(route, /if \(bucket && age\.bucket !== bucket\) continue;/);
  assert.match(route, /summary\[age\.bucket\] = money\(summary\[age\.bucket\] \+ outstanding\);/);
});

test('the three tablet-era writes fall back to the offline queue instead of losing the entry', () => {
  for (const [file, path] of [
    ['features/inventories/modals/AdjustStockModal.tsx', '/inventory-entries/'],
    ['app/sales-returns/index.tsx', '/sales-returns'],
    ['screens/integrated/RouteScreen_inventorydispatch.tsx', '/dispatches'],
  ]) {
    const source = read(file);
    assert.match(source, /import \{ submitOrQueue \} from/, `${file} should use the shared queue policy`);
    assert.match(source, /path: [`']/, `${file} should declare the queued path`);
    assert.ok(source.includes(path), `${file} should queue ${path}`);
    assert.match(source, /idempotencyKey: createMutationKey\(/, `${file} should keep the retry idempotent`);
  }
});

test('queued writes stay visible and replayable from the screens that create them', () => {
  const banner = read('components/PendingWritesBanner.tsx');
  assert.match(banner, /if \(pending\.length === 0\) return null;/);
  assert.match(banner, /await sync\(\)/);
  assert.match(banner, /result\.discarded\.length > 0/);
  for (const file of [
    'features/inventories/components/InventoryControlsBar.tsx',
    'app/sales-returns/index.tsx',
    'screens/integrated/RouteScreen_inventorydispatch.tsx',
  ]) {
    assert.match(read(file), /<PendingWritesBanner \/>/, `${file} should mount the banner`);
  }
  assert.match(
    read('screens/integrated/RouteScreen_inventories.tsx'),
    /<InventoryControlsBar/,
    'the inventories screen should render the bar that carries the banner',
  );
});

test('the busiest tables keep the decision columns on a tablet', () => {
  const expectations = {
    'screens/integrated/RouteScreen_payments.tsx': ['mode'],
    'app/parties/customers.tsx': ['gstin', 'contactPerson', 'phone', 'city'],
    'app/parties/vendors.tsx': ['gstin', 'contactPerson', 'phone', 'city'],
    'app/invoices/sale.tsx': ['overdue'],
    'app/invoices/purchase.tsx': ['overdue'],
    'screens/integrated/RouteScreen_orders.tsx': ['items'],
    'screens/integrated/RouteScreen_audit.tsx': ['ip'],
  };
  for (const [file, keys] of Object.entries(expectations)) {
    const source = read(file);
    const secondary = (source.match(/priority: 'secondary'/g) || []).length;
    assert.ok(secondary >= keys.length, `${file} should mark ${keys.length} supporting column(s), found ${secondary}`);
  }
  const table = read('components/DataTable.tsx');
  assert.match(table, /if \(isTablet\) return columns\.filter\(col => col\.priority !== 'secondary'\);/);
});

test('repeating line-item inputs announce which line they belong to', () => {
  const sale = read('features/invoices/sale/modals/AddInvoiceModal.tsx');
  const purchase = read('features/invoices/purchase/modals/PurchaseInvoiceItemsCard.tsx');
  for (const [file, source] of [['sale', sale], ['purchase', purchase]]) {
    assert.match(source, /const lineLabel = .*idx|const lineLabel = .*index/, `${file} should name each line`);
    assert.match(source, /accessibilityLabel=\{`Boxes for \$\{lineLabel\}`\}|accessibilityLabel=\{`Quantity for \$\{lineLabel\}`\}/);
  }
  assert.match(sale, /accessibilityLabel=\{`Net rate for \$\{lineLabel\}`\}/);
  assert.match(sale, /accessibilityLabel="Customer"/);
  assert.match(sale, /accessibilityLabel="Billing address"/);
});
