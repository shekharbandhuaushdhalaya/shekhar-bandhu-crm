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


/**
 * Group finalized sales by Indian financial-year month using the same taxable
 * base as the dashboard revenue KPI. Legacy invoices fall back to amount.
 * The returned order is Apr through Mar.
 */
export function getMonthlySalesByFinancialYear(
  invoices: Array<SalesInvoiceRevenueSource & { date?: string | Date | null }>,
  startYear: number
): number[] {
  const monthlyTotals = Array(12).fill(0) as number[];

  invoices.forEach((invoice) => {
    if (!invoice?.isFinalized || !invoice.date) return;
    const timestamp = invoice.date instanceof Date ? invoice.date.getTime() : Date.parse(String(invoice.date));
    if (!Number.isFinite(timestamp)) return;

    const date = new Date(timestamp);
    const year = date.getFullYear();
    const month = date.getMonth();
    const inFinancialYear = (month >= 3 && year === startYear) || (month < 3 && year === startYear + 1);
    if (!inFinancialYear) return;

    const monthIndex = month >= 3 ? month - 3 : month + 9;
    const amount = Number(invoice.baseAmount ?? invoice.amount ?? 0);
    if (Number.isFinite(amount)) monthlyTotals[monthIndex] += amount;
  });

  return monthlyTotals;
}
