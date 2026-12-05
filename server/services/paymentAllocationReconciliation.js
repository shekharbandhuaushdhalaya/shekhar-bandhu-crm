function money(value) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Number(amount.toFixed(2)) : 0;
}

function id(value) {
  if (value && typeof value === 'object' && value._id != null) return String(value._id);
  return value == null ? '' : String(value);
}

/**
 * Read-only, cross-check of payment allocation evidence against the matching
 * invoice-side payment references. It deliberately does not rewrite balances.
 */
function reconcilePaymentAllocations(payments = [], invoices = []) {
  const invoiceById = new Map(invoices.map(invoice => [id(invoice._id), invoice]));
  const discrepancies = [];
  const totals = { paymentAmount: 0, allocatedAmount: 0, unallocatedAmount: 0 };
  const selectedPayments = new Map(payments.map(payment => [id(payment._id), payment]));

  payments.forEach(payment => {
    if (payment.status === 'reversed') return;
    const paymentId = id(payment._id);
    const amount = money(payment.amount);
    const unallocated = money(payment.unallocatedAmount);
    const allocations = Array.isArray(payment.allocations) ? payment.allocations : [];
    const allocated = money(allocations.reduce((sum, allocation) =>
      sum + money(allocation.amountApplied ?? allocation.amountAllocated), 0));

    totals.paymentAmount = money(totals.paymentAmount + amount);
    totals.allocatedAmount = money(totals.allocatedAmount + allocated);
    totals.unallocatedAmount = money(totals.unallocatedAmount + unallocated);

    if (allocated > amount + 0.01) {
      discrepancies.push({ code: 'PAYMENT_OVERALLOCATED', paymentId });
    }
    if (Math.abs(money(amount - allocated) - unallocated) > 0.01) {
      discrepancies.push({ code: 'PAYMENT_UNALLOCATED_MISMATCH', paymentId });
    }

    allocations.forEach(allocation => {
      const invoiceId = id(allocation.invoiceId);
      const invoice = invoiceById.get(invoiceId);
      const amountApplied = money(allocation.amountApplied ?? allocation.amountAllocated);
      if (!invoice) {
        discrepancies.push({ code: 'ALLOCATED_INVOICE_NOT_FOUND', paymentId, invoiceId });
        return;
      }
      const invoiceSideAmount = money((invoice.payments || [])
        .filter(row => id(row.paymentId) === paymentId)
        .reduce((sum, row) => sum + money(row.amountApplied ?? row.amountAllocated), 0));
      if (Math.abs(invoiceSideAmount - amountApplied) > 0.01) {
        discrepancies.push({ code: 'INVOICE_PAYMENT_LINK_MISMATCH', paymentId, invoiceId });
      }
    });
  });

  invoices.forEach(invoice => {
    (invoice.payments || []).forEach(row => {
      const paymentId = id(row.paymentId);
      if (!paymentId || !selectedPayments.has(paymentId)) return;
      const payment = selectedPayments.get(paymentId);
      const matching = (payment.allocations || [])
        .filter(allocation => id(allocation.invoiceId) === id(invoice._id))
        .reduce((sum, allocation) => sum + money(allocation.amountApplied ?? allocation.amountAllocated), 0);
      const invoiceAmount = money(row.amountApplied ?? row.amountAllocated);
      if (Math.abs(matching - invoiceAmount) > 0.01) {
        discrepancies.push({ code: 'PAYMENT_ALLOCATION_LINK_MISMATCH', paymentId, invoiceId: id(invoice._id) });
      }
    });
  });

  return {
    reconciled: discrepancies.length === 0,
    paymentCount: payments.filter(payment => payment.status !== 'reversed').length,
    invoiceCount: invoices.length,
    discrepancyCount: discrepancies.length,
    totals,
    discrepancies,
  };
}

module.exports = { reconcilePaymentAllocations };
