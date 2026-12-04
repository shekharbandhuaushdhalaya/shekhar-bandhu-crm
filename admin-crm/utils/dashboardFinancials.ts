export type SalesInvoiceRevenueSource = {
  isFinalized?: boolean;
  baseAmount?: number | string | null;
  amount?: number | string | null;
};

export type PartyBalanceSource = {
  regularBalance?: number | string | null;
  cashBalance?: number | string | null;
};

/**
 * Sum finalized invoice revenue on a taxable-base basis where available.
 * Legacy invoices without baseAmount fall back to amount.
 */
export function getFinalizedSalesRevenue(invoices: SalesInvoiceRevenueSource[]): number {
  return invoices.reduce((total, invoice) => {
    if (!invoice?.isFinalized) return total;
    const amount = Number(invoice.baseAmount ?? invoice.amount ?? 0);
    return total + (Number.isFinite(amount) ? amount : 0);
  }, 0);
}

/**
 * Customer/vendor balances are maintained in regularBalance and cashBalance.
 * Do not read the obsolete/non-schema pakkaBalance field.
 */
export function sumPartyBalances(parties: PartyBalanceSource[]): number {
  return parties.reduce((total, party) => {
    const regular = Number(party?.regularBalance ?? 0);
    const cash = Number(party?.cashBalance ?? 0);
    return total + (Number.isFinite(regular) ? regular : 0) + (Number.isFinite(cash) ? cash : 0);
  }, 0);
}

export type FinalizedNoteSource = {
  status?: string;
  partyType?: string;
  type?: string;
  baseAmount?: number | string | null;
  totalAmount?: number | string | null;
};

/**
 * Sum a finalized customer/vendor credit or debit note on a taxable-base
 * basis when available. Nullish fallback preserves legitimate zero values.
 */
export function sumFinalizedNoteAdjustments(
  notes: FinalizedNoteSource[],
  partyType: 'Customer' | 'Vendor',
  noteType: 'credit_note' | 'debit_note'
): number {
  return notes.reduce((total, note) => {
    if (note?.status !== 'finalized' || note.partyType !== partyType || note.type !== noteType) return total;
    const amount = Number(note.baseAmount ?? note.totalAmount ?? 0);
    return total + (Number.isFinite(amount) ? amount : 0);
  }, 0);
}
