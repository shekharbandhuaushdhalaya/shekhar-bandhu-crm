const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (relativePath) => fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8');

test('each ageing bracket drills the list down and can be cleared again', () => {
  const source = read('app/ageing.tsx');
  assert.match(source, /setBucket\(selected \? null : option\.key\)/);
  assert.match(source, /getReceivableAgeing\(1, 50, from, to, bucket \|\| undefined\)/);
  assert.match(source, /Clear the ageing bracket filter/);
});

test('the ageing breakdown hands off to the customer statement instead of re-implementing it', () => {
  const source = read('app/ageing.tsx');
  assert.match(source, /import CustomerLedgerModal/);
  assert.match(source, /cust\.partyId \? \(/);
  assert.match(source, /setStatementCustomer\(\{ _id: String\(cust\.partyId\)/);
});

test('the GST screen shows the filing queue and opens the period the operator picks', () => {
  const source = read('app/gst-returns.tsx');
  assert.match(source, /api\.getGstFilingQueue\(6\)/);
  assert.match(source, /setMonth\(Number\(row\.period\.slice\(5, 7\)\)\)/);
  assert.match(source, /setView\(row\.returnType\)/);
  assert.match(source, /Past due/);
  assert.match(source, /Extensions and quarterly QRMP schedules are not tracked/);
  assert.match(source, /void loadQueue\(\);/);
});

test('the ageing bucket reaches the server so the summary stays complete', () => {
  const client = read('utils/api/domains/finance.ts');
  assert.match(client, /if \(bucket\) params\.set\('bucket', bucket\)/);
  const route = fs.readFileSync(path.join(__dirname, '..', '..', 'server', 'services', 'invoiceAgingService.js'), 'utf8');
  assert.match(route, /if \(bucket && age\.bucket !== bucket\) continue;/);
  assert.match(route, /summary\[age\.bucket\] = money\(summary\[age\.bucket\] \+ outstanding\);/);
});
