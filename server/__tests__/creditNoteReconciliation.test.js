const { reconcileCreditNotes } = require('../services/creditNoteReconciliation');

describe('credit/debit note integrity reconciliation', () => {
  const customer = { _id: 'customer-1', partyType: 'Customer' };
  const vendor = { _id: 'vendor-1', partyType: 'Vendor' };
  const saleInvoice = { _id: 'sale-1', isFinalized: true, type: 'sale', customerId: 'customer-1' };
  const purchaseInvoice = { _id: 'purchase-1', isFinalized: true, type: 'purchase', vendorId: 'vendor-1' };

  test('accepts finalized customer credit notes and vendor debit notes with matching invoices', () => {
    const notes = [
      { _id: 'note-1', type: 'credit_note', partyType: 'Customer', partyId: 'customer-1', invoiceId: 'sale-1', baseAmount: 100, cgst: 9, sgst: 9, igst: 0, totalAmount: 118, status: 'finalized' },
      { _id: 'note-2', type: 'debit_note', partyType: 'Vendor', partyId: 'vendor-1', invoiceId: 'purchase-1', baseAmount: 50, cgst: 4.5, sgst: 4.5, igst: 0, totalAmount: 59, status: 'finalized' }
    ];
    const result = reconcileCreditNotes(notes, [customer, vendor], [saleInvoice, purchaseInvoice]);
    expect(result).toMatchObject({ reconciled: true, noteCount: 2, finalizedCount: 2, cancelledCount: 0, discrepancyCount: 0 });
    expect(result.discrepancies).toEqual([]);
  });

  test('detects missing party, invoice mismatch and arithmetic mismatch using discrepancy codes only', () => {
    const notes = [
      { _id: 'note-1', type: 'credit_note', partyType: 'Customer', partyId: 'missing', invoiceId: 'sale-1', baseAmount: 100, cgst: 9, sgst: 9, igst: 0, totalAmount: 120, status: 'finalized' },
      { _id: 'note-2', type: 'debit_note', partyType: 'Vendor', partyId: 'vendor-1', invoiceId: 'sale-1', baseAmount: 50, cgst: 0, sgst: 0, igst: 0, totalAmount: 50, status: 'cancelled' }
    ];
    const result = reconcileCreditNotes(notes, [customer, vendor], [saleInvoice]);
    expect(result.reconciled).toBe(false);
    expect(result.discrepancies.map(item => item.code)).toEqual(expect.arrayContaining([
      'PARTY_NOT_FOUND', 'NOTE_TOTAL_MISMATCH', 'PARTY_INVOICE_MISMATCH'
    ]));
    expect(JSON.stringify(result)).not.toContain('customer-1');
    expect(JSON.stringify(result)).not.toContain('note-1');
  });

  test('flags unfinalized or missing linked invoices and invalid amount components', () => {
    const notes = [
      { _id: 'note-3', type: 'credit_note', partyType: 'Customer', partyId: 'customer-1', invoiceId: 'missing-invoice', baseAmount: -1, cgst: 0, sgst: 0, igst: 0, totalAmount: -1, status: 'finalized' }
    ];
    const result = reconcileCreditNotes(notes, [customer], []);
    expect(result.discrepancies.map(item => item.code)).toEqual(expect.arrayContaining([
      'INVALID_NOTE_AMOUNT', 'LINKED_INVOICE_NOT_FINALIZED_OR_MISSING'
    ]));
  });

  test('keeps same raw id in customer and vendor collections type-scoped', () => {
    const notes = [
      { _id: 'note-4', type: 'credit_note', partyType: 'Vendor', partyId: 'shared-id', baseAmount: 10, cgst: 0, sgst: 0, igst: 0, totalAmount: 10, status: 'finalized' }
    ];
    const result = reconcileCreditNotes(notes, [{ _id: 'shared-id', partyType: 'Customer' }], []);
    expect(result.discrepancies.map(item => item.code)).toContain('PARTY_NOT_FOUND');
  });
});
