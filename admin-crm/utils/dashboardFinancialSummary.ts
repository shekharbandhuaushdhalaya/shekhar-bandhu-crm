import { getDashboardDateBounds } from './dashboardDateRanges';
import type { DashboardDateRange } from './dashboardDateRanges';
import type { InvoiceItem } from './api/types';
import { getFinalizedSalesCostEstimate } from './dashboardCostEstimate';
import { getFinalizedSalesRevenue, sumFinalizedNoteAdjustments } from './dashboardFinancials';

type DatedRecord = { date?: string | Date | null; createdAt?: string | Date | null };

function inDateRange(record: DatedRecord, from: number, to: number): boolean {
  const value = record.date ?? record.createdAt;
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(String(value ?? ''));
  return Number.isFinite(timestamp) && timestamp >= from && timestamp <= to;
}

/** Period-scoped invoice-derived revenue and margin. Balances and stock remain current-state metrics. */
export function getDashboardFinancialSummary(
  sales: Array<DatedRecord & { isFinalized?: boolean; baseAmount?: number | string | null; amount?: number | string | null; items?: InvoiceItem[] }>,
  purchases: Array<DatedRecord & { isFinalized?: boolean; items?: InvoiceItem[] }>,
  notes: Array<DatedRecord & { status?: string; partyType?: string; type?: string; baseAmount?: number | string | null; totalAmount?: number | string | null }>,
  range: DashboardDateRange,
  now = new Date()
): { revenue: number; cogs: number; grossProfit: number; from: string; to: string } {
  const { from, to } = getDashboardDateBounds(range, now);
  const fromTimestamp = Date.parse(from!);
  const toTimestamp = Date.parse(to!);
  const periodSales = sales.filter((invoice) => inDateRange(invoice, fromTimestamp, toTimestamp));
  const periodNotes = notes.filter((note) => inDateRange(note, fromTimestamp, toTimestamp));

  const revenue = getFinalizedSalesRevenue(periodSales)
    - sumFinalizedNoteAdjustments(periodNotes, 'Customer', 'credit_note')
    + sumFinalizedNoteAdjustments(periodNotes, 'Customer', 'debit_note');
  const cogs = getFinalizedSalesCostEstimate(periodSales, purchases)
    - sumFinalizedNoteAdjustments(periodNotes, 'Vendor', 'credit_note')
    + sumFinalizedNoteAdjustments(periodNotes, 'Vendor', 'debit_note');

  return { revenue, cogs, grossProfit: revenue - cogs, from: from!, to: to! };
}
