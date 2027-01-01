function money(value) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Number(amount.toFixed(2)) : 0;
}

function id(value) {
  if (value && typeof value === 'object' && value._id != null) return String(value._id);
  return value == null ? '' : String(value);
}

const allocationAmount = allocation => money(allocation.amountApplied ?? allocation.amountAllocated);

/**
 * The rule set, fed a page of payments and a page of invoices at a time.
 *
 * A reconciliation has to see every payment in the period, so the rows cannot be capped —
 * a cap answers with a smaller, plausible, wrong number. They can be fed in pages, though:
 * the caller reads a page, calls addPayments/addInvoices, and lets the page go. What is
 * kept is one row per allocation and per invoice-side reference, not the documents.
 *
 * `invoiceIds()` is what the caller pages the invoice read by: the invoices the payment
 * side points at are known only after every payment page has arrived, and the invoice read
 * needs them before it can start.
 */
function createPaymentAllocationReconciler() {
  const payments = [];
  const invoices = [];
  const invoiceIds = new Set();

  return {
    addPayments(page = []) {
      for (const payment of page) {
        const allocations = (Array.isArray(payment.allocations) ? payment.allocations : [])
          .map(allocation => ({ invoiceId: id(allocation.invoiceId), amount: allocationAmount(allocation) }));
        if (payment.status !== 'reversed') {
          for (const allocation of allocations) {
            if (allocation.invoiceId) invoiceIds.add(allocation.invoiceId);
          }
        }
        payments.push({
          paymentId: id(payment._id),
          reversed: payment.status === 'reversed',
          amount: money(payment.amount),
          unallocated: money(payment.unallocatedAmount),
          allocations,
        });
      }
    },

    addInvoices(page = []) {
      for (const invoice of page) {
        invoices.push({
          invoiceId: id(invoice._id),
          rows: (invoice.payments || []).map(row => ({
            paymentId: id(row.paymentId),
            amount: money(row.amountApplied ?? row.amountAllocated),
          })),
        });
      }
    },

    invoiceIds() {
      return [...invoiceIds];
    },

    finish() {
      const discrepancies = [];
      const totals = { paymentAmount: 0, allocatedAmount: 0, unallocatedAmount: 0 };
      const invoiceById = new Map(invoices.map(invoice => [invoice.invoiceId, invoice]));
      const invoiceSideSums = new Map();
      const invoiceSideSum = (paymentId, invoiceId) => {
        const key = `${paymentId}|${invoiceId}`;
        if (!invoiceSideSums.has(key)) {
          const invoice = invoiceById.get(invoiceId);
          invoiceSideSums.set(key, money((invoice ? invoice.rows : [])
            .filter(row => row.paymentId === paymentId)
            .reduce((sum, row) => sum + row.amount, 0)));
        }
        return invoiceSideSums.get(key);
      };

      let paymentCount = 0;
      for (const payment of payments) {
        if (payment.reversed) continue;
        paymentCount += 1;
        const { paymentId, amount, unallocated, allocations } = payment;
        const allocated = money(allocations.reduce((sum, allocation) => sum + allocation.amount, 0));

        totals.paymentAmount = money(totals.paymentAmount + amount);
        totals.allocatedAmount = money(totals.allocatedAmount + allocated);
        totals.unallocatedAmount = money(totals.unallocatedAmount + unallocated);

        if (allocated > amount + 0.01) {
          discrepancies.push({ code: 'PAYMENT_OVERALLOCATED', paymentId });
        }
        if (Math.abs(money(amount - allocated) - unallocated) > 0.01) {
          discrepancies.push({ code: 'PAYMENT_UNALLOCATED_MISMATCH', paymentId });
        }

        for (const allocation of allocations) {
          if (!invoiceById.has(allocation.invoiceId)) {
            discrepancies.push({ code: 'ALLOCATED_INVOICE_NOT_FOUND', paymentId, invoiceId: allocation.invoiceId });
            continue;
          }
          if (Math.abs(invoiceSideSum(paymentId, allocation.invoiceId) - allocation.amount) > 0.01) {
            discrepancies.push({ code: 'INVOICE_PAYMENT_LINK_MISMATCH', paymentId, invoiceId: allocation.invoiceId });
          }
        }
      }

      const allocationSums = new Map();
      for (const payment of payments) {
        for (const allocation of payment.allocations) {
          const key = `${payment.paymentId}|${allocation.invoiceId}`;
          allocationSums.set(key, money((allocationSums.get(key) || 0) + allocation.amount));
        }
      }
      const selected = new Set(payments.map(payment => payment.paymentId));

      for (const invoice of invoices) {
        for (const row of invoice.rows) {
          if (!row.paymentId || !selected.has(row.paymentId)) continue;
          const matching = allocationSums.get(`${row.paymentId}|${invoice.invoiceId}`) || 0;
          if (Math.abs(matching - row.amount) > 0.01) {
            discrepancies.push({ code: 'PAYMENT_ALLOCATION_LINK_MISMATCH', paymentId: row.paymentId, invoiceId: invoice.invoiceId });
          }
        }
      }

      return {
        reconciled: discrepancies.length === 0,
        paymentCount,
        invoiceCount: invoices.length,
        discrepancyCount: discrepancies.length,
        totals,
        discrepancies,
      };
    },
  };
}

/**
 * Read-only, cross-check of payment allocation evidence against the matching
 * invoice-side payment references. It deliberately does not rewrite balances.
 */
function reconcilePaymentAllocations(payments = [], invoices = []) {
  const reconciler = createPaymentAllocationReconciler();
  reconciler.addPayments(payments);
  reconciler.addInvoices(invoices);
  return reconciler.finish();
}

module.exports = { reconcilePaymentAllocations, createPaymentAllocationReconciler };
