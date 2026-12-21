const { reconcilePartyBalances, createPartyBalanceReconciler } = require('../services/partyBalanceReconciliation');

describe('Read-only party balance reconciliation', () => {
  test('rebuilds customer regular and cash balances from invoices, receipts and notes', () => {
    const result = reconcilePartyBalances({
      customers: [{ _id: 'customer-1', regularBalance: 60, cashBalance: 35 }],
      invoices: [
        { _id: 'sale-1', type: 'sale', customerId: 'customer-1', amount: 100, mode: 'regular', isFinalized: true },
        { _id: 'sale-2', type: 'sale', customerId: 'customer-1', amount: 50, mode: 'cash', isFinalized: true },
      ],
      payments: [
        { partyType: 'Customer', partyId: 'customer-1', type: 'receive', amount: 30, mode: 'regular', status: 'active' },
        { partyType: 'Customer', partyId: 'customer-1', type: 'receive', amount: 10, mode: 'cash', status: 'active' },
      ],
      notes: [
        { partyType: 'Customer', partyId: 'customer-1', type: 'credit_note', totalAmount: 10, invoiceId: 'sale-1', status: 'finalized' },
        { partyType: 'Customer', partyId: 'customer-1', type: 'credit_note', totalAmount: 5, invoiceId: 'sale-2', status: 'finalized' },
      ],
    });

    expect(result).toMatchObject({ reconciled: true, checkedPartyCount: 1, discrepancyCount: 0 });
  });

  test('rebuilds vendor balances using purchase invoices, payments and the established regular-note posting rule', () => {
    const result = reconcilePartyBalances({
      vendors: [{ _id: 'vendor-1', regularBalance: 155, cashBalance: 60 }],
      invoices: [
        { _id: 'purchase-1', type: 'purchase', vendorId: 'vendor-1', amount: 200, mode: 'regular', isFinalized: true },
        { _id: 'purchase-2', type: 'purchase', vendorId: 'vendor-1', amount: 80, mode: 'cash', isFinalized: true },
      ],
      payments: [
        { partyType: 'Vendor', partyId: 'vendor-1', type: 'make', amount: 40, mode: 'regular', status: 'active' },
        { partyType: 'Vendor', partyId: 'vendor-1', type: 'make', amount: 20, mode: 'cash', status: 'active' },
      ],
      notes: [
        { partyType: 'Vendor', partyId: 'vendor-1', type: 'debit_note', totalAmount: 5, invoiceId: 'purchase-1', status: 'finalized' },
        { partyType: 'Vendor', partyId: 'vendor-1', type: 'credit_note', totalAmount: 10, invoiceId: 'purchase-1', status: 'finalized' },
      ],
    });

    expect(result).toMatchObject({ reconciled: true, checkedPartyCount: 1, discrepancyCount: 0 });
  });

  test('reports only aggregate mismatch codes and never includes party identifiers', () => {
    const result = reconcilePartyBalances({
      customers: [{ _id: 'private-customer-id', regularBalance: 900, cashBalance: 0 }],
      invoices: [{ _id: 'invoice-private-id', type: 'sale', customerId: 'private-customer-id', amount: 100, mode: 'regular', isFinalized: true }],
    });

    expect(result.reconciled).toBe(false);
    expect(result.discrepancies).toEqual([{ code: 'CUSTOMER_REGULAR_BALANCE_MISMATCH' }]);
    expect(JSON.stringify(result)).not.toContain('private-customer-id');
    expect(JSON.stringify(result)).not.toContain('invoice-private-id');
  });

  test('excludes reversed payments and draft invoices and notes', () => {
    const result = reconcilePartyBalances({
      customers: [{ _id: 'customer-2', regularBalance: 0, cashBalance: 0 }],
      invoices: [
        { _id: 'draft', type: 'sale', customerId: 'customer-2', amount: 500, mode: 'regular', isFinalized: false },
      ],
      payments: [
        { partyType: 'Customer', partyId: 'customer-2', type: 'receive', amount: 200, mode: 'regular', status: 'reversed' },
      ],
      notes: [
        { partyType: 'Customer', partyId: 'customer-2', type: 'debit_note', totalAmount: 100, status: 'draft' },
      ],
    });
    expect(result).toMatchObject({ reconciled: true, discrepancyCount: 0 });
  });

  test('does not inspect or disclose cash balance discrepancies without cash access', () => {
    const result = reconcilePartyBalances({
      customers: [{ _id: 'customer-3', regularBalance: 0, cashBalance: 999 }],
      invoices: [{ _id: 'cash-sale', type: 'sale', customerId: 'customer-3', amount: 10, mode: 'cash', isFinalized: true }],
      includeCash: false,
    });
    expect(result).toMatchObject({ reconciled: true, cashChecksSkipped: true, discrepancyCount: 0 });
  });


  test('paging the movements gives the same answer as reading them in one go', () => {
    const customers = [{ _id: 'customer-1', regularBalance: 200, cashBalance: 20 }];
    const invoices = [
      { _id: 'i1', type: 'sale', customerId: 'customer-1', amount: 100, mode: 'regular', isFinalized: true },
      { _id: 'i2', type: 'sale', customerId: 'customer-1', amount: 150, mode: 'regular', isFinalized: true },
      { _id: 'i3', type: 'sale', customerId: 'customer-1', amount: 40, mode: 'cash', isFinalized: true },
      { _id: 'i4', type: 'sale', customerId: 'customer-1', amount: 999, mode: 'regular', isFinalized: false },
    ];
    const payments = [
      { partyType: 'Customer', partyId: 'customer-1', type: 'receive', amount: 30, mode: 'regular', status: 'active' },
      { partyType: 'Customer', partyId: 'customer-1', type: 'receive', amount: 20, mode: 'cash', status: 'active' },
      { partyType: 'Customer', partyId: 'customer-1', type: 'receive', amount: 77, mode: 'regular', status: 'reversed' },
    ];
    const notes = [
      { partyType: 'Customer', partyId: 'customer-1', type: 'credit_note', totalAmount: 20, invoiceId: 'i2', status: 'finalized' },
      { partyType: 'Customer', partyId: 'customer-1', type: 'credit_note', totalAmount: 5, invoiceId: 'i3', status: 'finalized' },
    ];

    const single = reconcilePartyBalances({ customers, invoices, payments, notes });

    const paged = createPartyBalanceReconciler({ customers, notes });
    paged.addInvoices(invoices.slice(0, 2));
    paged.addInvoices(invoices.slice(2));
    paged.addPayments(payments.slice(0, 1));
    paged.addPayments(payments.slice(1));
    paged.addNotes(notes);

    expect(paged.finish()).toEqual(single);
  });

  test('reports orphan party references and invalid financial amounts', () => {
    const result = reconcilePartyBalances({
      customers: [{ _id: 'customer-4', regularBalance: 0, cashBalance: 0 }],
      invoices: [
        { _id: 'orphan-sale', type: 'sale', customerId: 'missing-customer', amount: 10, mode: 'regular', isFinalized: true },
        { _id: 'bad-sale', type: 'sale', customerId: 'customer-4', amount: -2, mode: 'regular', isFinalized: true },
      ],
    });
    expect(result.discrepancies.map(row => row.code)).toEqual(expect.arrayContaining([
      'ORPHAN_PARTY_REFERENCE',
      'INVALID_FINANCIAL_DOCUMENT_AMOUNT',
    ]));
  });
});
