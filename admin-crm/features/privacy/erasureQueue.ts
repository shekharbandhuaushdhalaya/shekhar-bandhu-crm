import type { ErasureRequestRow, ErasureRequestStatus } from '../../utils/api/domains/privacy';

/**
 * What the queue screen needs to decide, separated from the screen so it can be tested without a
 * renderer. A statutory request has a clock on it; the arithmetic that turns `dueAt` into a word a
 * person can act on is the part most likely to be wrong, so it lives here.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export function daysUntilDue(row: Pick<ErasureRequestRow, 'dueAt'>, now: Date = new Date()): number {
  return Math.ceil((new Date(row.dueAt).getTime() - now.getTime()) / DAY_MS);
}

/** Only a request still waiting on the firm can be late; a decided one has stopped counting. */
export function isOverdue(row: Pick<ErasureRequestRow, 'status' | 'dueAt'>, now: Date = new Date()): boolean {
  return row.status === 'pending' && daysUntilDue(row, now) < 0;
}

export function dueLabel(row: Pick<ErasureRequestRow, 'status' | 'dueAt'>, now: Date = new Date()): string {
  if (row.status !== 'pending') return 'Closed';
  const days = daysUntilDue(row, now);
  if (days < 0) return `Overdue by ${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'}`;
  if (days === 0) return 'Due today';
  return `Due in ${days} day${days === 1 ? '' : 's'}`;
}

export type ErasureAction = 'approve' | 'reject' | 'execute';

/**
 * The actions a row offers, and no others: a request is decided once, and an erasure runs only
 * after somebody has agreed to it. The server refuses the rest, so showing the rest would only
 * teach the operator to argue with an error message.
 */
export function actionsFor(status: ErasureRequestStatus): ErasureAction[] {
  if (status === 'pending') return ['approve', 'reject'];
  if (status === 'approved') return ['execute'];
  return [];
}

export interface QueueSummary {
  pending: number;
  approved: number;
  executed: number;
  rejected: number;
  overdue: number;
}

export function summarise(rows: Array<Pick<ErasureRequestRow, 'status' | 'dueAt'>>, now: Date = new Date()): QueueSummary {
  const summary: QueueSummary = { pending: 0, approved: 0, executed: 0, rejected: 0, overdue: 0 };
  for (const row of rows) {
    summary[row.status] += 1;
    if (isOverdue(row, now)) summary.overdue += 1;
  }
  return summary;
}

/** The row's one-line identity, because the erasure is about to make the name unreadable again. */
export function partyLine(row: Pick<ErasureRequestRow, 'partyType' | 'partyLabel'>): string {
  const name = row.partyLabel || 'Unnamed record';
  const kind = row.partyType === 'medicalRepresentative' ? 'medical representative' : row.partyType;
  return `${name} — ${kind}`;
}
