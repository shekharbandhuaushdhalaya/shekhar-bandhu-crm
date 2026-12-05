const { reconcilePaymentAllocations } = require('../services/paymentAllocationReconciliation');

describe('Read-only payment allocation reconciliation', () => {
  test('confirms payment and invoice allocation evidence when both sides agree', () => {
    const payment = {
      _id: 'payment-1', status: 'active', amount: 100, unallocatedAmount: 25,
      allocations: [{ invoiceId: 'invoice-1', amountAllocated: 75 }]
    };
    const invoice = {
      _id: 'invoice-1',
      payments: [{ paymentId: 'payment-1', amountApplied: 75 }]
    };

    expect(reconcilePaymentAllocations([payment], [invoice])).toMatchObject({
      reconciled: true, paymentCount: 1, invoiceCount: 1, discrepancyCount: 0,
      totals: { paymentAmount: 100, allocatedAmount: 75, unallocatedAmount: 25 }
    });
  });

  test('reports over-allocation, unallocated mismatch and missing invoice-side link', () => {
    const result = reconcilePaymentAllocations([{
      _id: 'payment-2', status: 'active', amount: 100, unallocatedAmount: 10,
      allocations: [{ invoiceId: 'invoice-2', amountApplied: 110 }]
    }], [{
      _id: 'invoice-2', payments: []
    }]);

    expect(result.reconciled).toBe(false);
    expect(result.discrepancies.map(row => row.code)).toEqual(expect.arrayContaining([
      'PAYMENT_OVERALLOCATED',
      'PAYMENT_UNALLOCATED_MISMATCH',
      'INVOICE_PAYMENT_LINK_MISMATCH'
    ]));
  });

  test('reports missing allocated invoices and mismatched reverse links', () => {
    const result = reconcilePaymentAllocations([{
      _id: 'payment-3', status: 'active', amount: 40, unallocatedAmount: 0,
      allocations: [{ invoiceId: 'missing-invoice', amountAllocated: 40 }]
    }], [{
      _id: 'invoice-3',
      payments: [{ paymentId: 'payment-3', amountApplied: 15 }]
    }]);

    expect(result.discrepancies.map(row => row.code)).toEqual(expect.arrayContaining([
      'ALLOCATED_INVOICE_NOT_FOUND',
      'PAYMENT_ALLOCATION_LINK_MISMATCH'
    ]));
  });

  test('ignores reversed payments in totals and discrepancy checks', () => {
    const result = reconcilePaymentAllocations([{
      _id: 'payment-4', status: 'reversed', amount: 100, unallocatedAmount: 0,
      allocations: [{ invoiceId: 'missing', amountApplied: 100 }]
    }], []);

    expect(result).toMatchObject({
      reconciled: true, paymentCount: 0, discrepancyCount: 0,
      totals: { paymentAmount: 0, allocatedAmount: 0, unallocatedAmount: 0 }
    });
  });

  test('treats legacy amountAllocated and amountApplied fields consistently', () => {
    const result = reconcilePaymentAllocations([{
      _id: 'payment-5', status: 'active', amount: 50, unallocatedAmount: 0,
      allocations: [{ invoiceId: 'invoice-5', amountAllocated: 50 }]
    }], [{
      _id: 'invoice-5', payments: [{ paymentId: 'payment-5', amountAllocated: 50 }]
    }]);

    expect(result.reconciled).toBe(true);
  });
});
