import { getDashboardDateBounds } from './dashboardDateRanges';
import type { DashboardDateRange } from './dashboardDateRanges';
import { getFinalizedSalesRevenue, sumFinalizedNoteAdjustments } from './dashboardFinancials';

type DatedRecord = { date?: string | Date | null; createdAt?: string | Date | null };

function inDateRange(record: DatedRecord, from: number, to: number): boolean {
  const value = record.date ?? record.createdAt;
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(String(value ?? ''));
  return Number.isFinite(timestamp) && timestamp >= from && timestamp <= to;
}

/**
 * Period-scoped invoice revenue, net of finalized customer credit and debit notes.
 *
 * This used to return a margin too, priced from purchase rates held on the sale
 * invoices. That was a second profit policy beside the ledger's P&L, so the margin is
 * gone: profit is read in Accounting, and this function answers revenue only.
 */
export function getDashboardFinancialSummary(
  sales: Array<DatedRecord & { isFinalized?: boolean; baseAmount?: number | string | null; amount?: number | string | null }>,
  notes: Array<DatedRecord & { status?: string; partyType?: string; type?: string; baseAmount?: number | string | null; totalAmount?: number | string | null }>,
  range: DashboardDateRange,
  now = new Date()
): { revenue: number; from: string; to: string } {
  const { from, to } = getDashboardDateBounds(range, now);
  const fromTimestamp = Date.parse(from!);
  const toTimestamp = Date.parse(to!);
  const periodSales = sales.filter((invoice) => inDateRange(invoice, fromTimestamp, toTimestamp));
  const periodNotes = notes.filter((note) => inDateRange(note, fromTimestamp, toTimestamp));

  const revenue = getFinalizedSalesRevenue(periodSales)
    - sumFinalizedNoteAdjustments(periodNotes, 'Customer', 'credit_note')
    + sumFinalizedNoteAdjustments(periodNotes, 'Customer', 'debit_note');

  return { revenue, from: from!, to: to! };
}
