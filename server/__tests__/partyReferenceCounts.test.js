const fs = require('node:fs');
const path = require('node:path');

describe('customer and vendor deletion integrity', () => {
  test('customer deletion checks all supported commercial and accounting references before delete', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/sales/customers.js'), 'utf8');
    const handler = route.slice(route.indexOf("router.delete('/:id'"), route.indexOf('// GET /api/customers/export-csv'));
    expect(handler).toContain('getCustomerReferenceCounts(customer._id)');
    expect(handler).toContain('hasReferences(referenceCounts)');
    expect(handler).toContain("code: 'CUSTOMER_HAS_REFERENCES'");
    expect(handler.indexOf('getCustomerReferenceCounts(customer._id)')).toBeLessThan(handler.indexOf('Customer.deleteOne'));
    expect(handler).toContain('referenceCounts');
  });

  test('vendor deletion checks purchasing, inventory and compliance references before delete', () => {
    const route = fs.readFileSync(path.join(__dirname, '../routes/sales/vendors.js'), 'utf8');
    const handler = route.slice(route.indexOf("router.delete('/:id'"));
    expect(handler).toContain('getVendorReferenceCounts(vendor._id)');
    expect(handler).toContain('hasReferences(referenceCounts)');
    expect(handler).toContain("code: 'VENDOR_HAS_REFERENCES'");
    expect(handler.indexOf('getVendorReferenceCounts(vendor._id)')).toBeLessThan(handler.indexOf('Vendor.deleteOne'));
    expect(handler).toContain('referenceCounts');
  });

  test('reference guard includes the key linked models and party-type discriminators', () => {
    const helper = fs.readFileSync(path.join(__dirname, '../utils/partyReferenceCounts.js'), 'utf8');
    for (const model of ['Invoice', 'Order', 'Challan', 'Quotation', 'Payment', 'CreditNote', 'SalesReturn',
      'PurchaseOrder', 'GoodsReceivedNote', 'RawMaterialEntry', 'SupplierReturn', 'SupplierQuotation', 'VendorQualification']) {
      expect(helper).toContain(`require('../models/${model}')`);
    }
    expect(helper).toContain("partyType: 'Customer'");
    expect(helper).toContain("partyType: 'Vendor'");
    // Debit notes have no model any more, so the guard reads their legacy collection and
    // keeps the lower-case discriminators those documents were written with.
    expect(helper).not.toContain('models/DebitNote');
    expect(helper).toMatch(/collection\('debitnotes'\)/);
    expect(helper).toContain("countLegacyDebitNotes('customer'");
    expect(helper).toContain("countLegacyDebitNotes('vendor'");
  });
});
