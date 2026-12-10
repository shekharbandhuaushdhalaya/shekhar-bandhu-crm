const { buildPartyLedger } = require('../services/partyLedgerService');

describe('party ledger source references', () => {
  test('preserves exact invoice, payment and credit/debit note source identifiers', () => {
    const invoiceId = 'invoice-1';
    const paymentId = 'payment-1';
    const creditNoteId = 'credit-note-1';
    const ledger = buildPartyLedger({
      partyType: 'Customer',
      partyId: 'customer-1',
      invoices: [{
        _id: invoiceId,
        type: 'sale',
        invoiceNo: 'INV-001',
        date: '2026-12-01T10:00:00.000Z',
        amount: 1200,
        isFinalized: true,
        status: 'finalized',
      }],
      payments: [{
        _id: paymentId,
        type: 'receive',
        referenceNo: 'UTR-001',
        date: '2026-12-02T10:00:00.000Z',
        amount: 500,
        status: 'active',
        mode: 'regular',
      }],
      notes: [{
        _id: creditNoteId,
        type: 'credit_note',
        noteNo: 'CN-001',
        date: '2026-12-03T10:00:00.000Z',
        totalAmount: 100,
        invoiceId,
        status: 'finalized',
      }],
    });

    expect(ledger.entries).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: invoiceId, sourceType: 'invoice', documentNo: 'INV-001' }),
      expect.objectContaining({ id: paymentId, sourceType: 'payment', documentNo: 'UTR-001' }),
      expect.objectContaining({ id: creditNoteId, sourceType: 'credit-note', documentNo: 'CN-001', linkedInvoiceNo: 'INV-001' }),
    ]));
  });

  test('does not expose cash payment references when cash access is disabled', () => {
    const ledger = buildPartyLedger({
      partyType: 'Customer',
      partyId: 'customer-1',
      payments: [{
        _id: 'cash-payment-1',
        type: 'receive',
        referenceNo: 'CASH-001',
        date: '2026-12-02T10:00:00.000Z',
        amount: 500,
        status: 'active',
        mode: 'cash',
      }],
      includeCash: false,
    });

    expect(ledger.entries).toHaveLength(0);
  });
});
