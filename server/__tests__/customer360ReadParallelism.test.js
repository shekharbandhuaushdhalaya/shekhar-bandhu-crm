'use strict';

const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(
  path.join(__dirname, '../routes/sales/salesIntelligence.js'),
  'utf8'
);

describe('customer 360 read parallelisation', () => {
  test('loads outstanding invoices alongside independent customer activity reads', () => {
    const route = source.match(/router\.get\('\/customers\/\:id\/360'[\s\S]*?\n\}\);/);
    expect(route).not.toBeNull();
    expect(route[0]).toMatch(/const \[orders, challans, invoices, payments, visits, promises, openInvoices\] = await Promise\.all\(\[/);
    expect(route[0]).toMatch(/outstanding\(customer\._id\)/);
    expect(route[0]).not.toMatch(/const openInvoices = await outstanding/);
    expect(route[0]).toMatch(/creditHealth\(customer,openInvoices,promises\)/);
  });
});
