const test = require('node:test');
const assert = require('node:assert/strict');
const { SEARCH_SOURCE_PERMISSIONS, permittedSearchSources, searchTarget } = require('../.test-dist/utils/globalSearch.js');

const canOnly = (...granted) => permission => granted.includes(permission);

test('a user with no view permissions can query no search source', () => {
  assert.deepEqual(permittedSearchSources(canOnly()), []);
});

test('each source is available only with its own permission', () => {
  assert.deepEqual(permittedSearchSources(canOnly('audit:view')), ['auditLogs']);
  assert.deepEqual(permittedSearchSources(canOnly('manufacturing:view')), ['batches']);
  assert.deepEqual(permittedSearchSources(canOnly('payment:view')), ['payments']);
  assert.deepEqual(permittedSearchSources(canOnly('mr:view')), ['medicalReps']);
});

test('shared permissions open every source that depends on them and no others', () => {
  assert.deepEqual(permittedSearchSources(canOnly('invoice:view')).sort(), ['purchaseInvoices', 'salesInvoices']);
  assert.deepEqual(permittedSearchSources(canOnly('vendor:view')).sort(), ['goodsReceivedNotes', 'purchaseOrders', 'vendors']);
});

test('a manufacturing-only role never sees finance, procurement or audit sources', () => {
  const sources = permittedSearchSources(canOnly('manufacturing:view', 'product:view'));
  assert.deepEqual(sources.sort(), ['batches', 'products']);
  for (const hidden of ['payments', 'auditLogs', 'salesInvoices', 'vendors', 'purchaseOrders']) assert.ok(!sources.includes(hidden));
});

test('every source has a permission and the full permission set opens them all', () => {
  const all = Object.keys(SEARCH_SOURCE_PERMISSIONS);
  assert.equal(all.length, 13);
  assert.ok(all.every(source => /^[a-z]+:view$/.test(SEARCH_SOURCE_PERMISSIONS[source])));
  assert.equal(permittedSearchSources(() => true).length, all.length);
});

test('result types deep link to the owning screen with the identifying value', () => {
  assert.deepEqual(searchTarget({ _type: 'batch', batchNo: 'BN-26-001' }), { pathname: '/manufacturing', params: { tab: 'batches', search: 'BN-26-001' } });
  assert.deepEqual(searchTarget({ _type: 'grn', grnNo: 'GRN-9' }), { pathname: '/grn', params: { search: 'GRN-9', status: 'all' } });
  assert.deepEqual(searchTarget({ _type: 'dispatch', dispatchNo: 'D-4' }), { pathname: '/inventorydispatch', params: { search: 'D-4', allDates: '1' } });
  assert.deepEqual(searchTarget({ _type: 'salesReturn', _id: 'r1' }), { pathname: '/sales-returns', params: { returnId: 'r1' } });
  assert.deepEqual(searchTarget({ _type: 'purchaseOrder', poNo: 'PO-7', _id: 'p1' }), { pathname: '/purchase-orders', params: { search: 'PO-7', poId: 'p1' } });
  assert.deepEqual(searchTarget({ _type: 'audit', description: 'Updated stock', action: 'UPDATE' }), { pathname: '/audit', params: { search: 'Updated stock' } });
  assert.deepEqual(searchTarget({ _type: 'audit', action: 'UPDATE' }), { pathname: '/audit', params: { search: 'UPDATE' } });
});

test('invoice and party results fall back across field spellings', () => {
  assert.equal(searchTarget({ _type: 'sale_invoice', invoiceNumber: 'S-1' }).params.search, 'S-1');
  assert.equal(searchTarget({ _type: 'sale_invoice', invoiceNo: 'S-2' }).params.search, 'S-2');
  assert.equal(searchTarget({ _type: 'purchase_invoice', invoiceNo: 'P-2' }).pathname, '/invoices/purchase');
  assert.equal(searchTarget({ _type: 'payment', receiptNumber: 'R-3' }).params.search, 'R-3');
  assert.equal(searchTarget({ _type: 'customer', companyName: 'Acme' }).params.search, 'Acme');
  assert.equal(searchTarget({ _type: 'vendor', name: 'V Ltd' }).pathname, '/parties/vendors');
});

test('navigation rows keep their route and params, and unknown types do not navigate', () => {
  assert.equal(searchTarget({ _type: 'route', path: '/reports' }), '/reports');
  assert.deepEqual(searchTarget({ _type: 'route', path: '/reports', params: { tab: 'x' } }), { pathname: '/reports', params: { tab: 'x' } });
  assert.equal(searchTarget({ _type: 'mystery' }), null);
  assert.equal(searchTarget(null), null);
});
