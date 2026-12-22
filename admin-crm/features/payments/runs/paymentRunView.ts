import type { PaymentRunAdvice, PaymentRunLine, PaymentRunStatus } from '../../../utils/api/types/finance';

/** The three state changes a screen can offer. Advice is a read and is always available. */
export type RunActionKind = 'approve' | 'post' | 'cancel';

export interface RunActionState {
  kind: RunActionKind;
  enabled: boolean;
  /** Empty when enabled: the button shows the reason instead of disabling silently. */
  reason: string;
}

export interface RunForActions {
  status: PaymentRunStatus;
  createdByUserId?: string | null;
}

export interface RunViewer {
  userId?: string | null;
  canApprove: boolean;
  canCreate: boolean;
}

const MAKER_CHECKER = 'A second person must approve';
const NEEDS_APPROVE = 'Needs payment:approve';
const NEEDS_CREATE = 'Needs payment:create';

/**
 * What the server will accept, offered before the request instead of after the rejection:
 * approve on a draft by somebody other than its maker, post on an approved run, cancel on
 * either. Posted and cancelled runs are read-only.
 */
export function runActions(run: RunForActions, viewer: RunViewer): RunActionState[] {
  if (run.status === 'posted' || run.status === 'cancelled') return [];

  const actions: RunActionState[] = [];
  if (run.status === 'draft') {
    const isMaker = !!run.createdByUserId && String(run.createdByUserId) === String(viewer.userId ?? '');
    actions.push({
      kind: 'approve',
      enabled: viewer.canApprove && !isMaker,
      reason: !viewer.canApprove ? NEEDS_APPROVE : isMaker ? MAKER_CHECKER : '',
    });
  }
  if (run.status === 'approved') {
    actions.push({ kind: 'post', enabled: viewer.canCreate, reason: viewer.canCreate ? '' : NEEDS_CREATE });
  }
  actions.push({ kind: 'cancel', enabled: viewer.canCreate, reason: viewer.canCreate ? '' : NEEDS_CREATE });
  return actions;
}

export interface VendorGroup {
  key: string;
  vendorName: string;
  amount: number;
  invoices: number;
}

/** Two decimal places, and a bad number counts as zero rather than poisoning a total. */
export function roundMoney(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? Math.round(number * 100) / 100 : 0;
}

/** Largest vendor first: that is the line a checker reads before signing. */
/**
 * What the bank releases for a vendor once TDS is withheld. The advice and the run agree on
 * this number or the remittance letter is wrong, so both are computed here.
 */
export function netOfTds(amount: number, tds?: number | null): number {
  return roundMoney(Math.max(0, roundMoney(amount) - roundMoney(tds)));
}

export function groupLinesByVendor(lines: PaymentRunLine[]): VendorGroup[] {
  const groups = new Map<string, VendorGroup>();
  for (const line of lines || []) {
    const key = String(line.vendorId || line.vendorName || 'unassigned');
    const group = groups.get(key) || { key, vendorName: line.vendorName || 'Unassigned vendor', amount: 0, invoices: 0 };
    group.amount = roundMoney(group.amount + roundMoney(line.amount));
    group.invoices += 1;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.amount - a.amount || a.vendorName.localeCompare(b.vendorName));
}

/**
 * The vendor subtotals must add up to the run total before anybody is asked to pay it.
 * A mismatch is a stale advice, and a stale advice is a wrong remittance letter.
 */
export function adviceAgrees(advice: PaymentRunAdvice): boolean {
  const sum = (advice.vendors || []).reduce((total, vendor) => total + roundMoney(vendor.amount), 0);
  return Math.abs(roundMoney(sum) - roundMoney(advice.totals?.amount)) < 0.01;
}

/**
 * The financial year a date belongs to, April to March, so the TDS schedule opens on the
 * year the firm is in rather than on the calendar year.
 */
export function financialYearLabel(date: Date = new Date()): string {
  const startYear = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

/** The label `by` years along, for stepping the schedule back and forward. */
export function shiftFinancialYear(label: string, by: number): string {
  const startYear = Number(String(label).slice(0, 4)) + by;
  if (!Number.isFinite(startYear)) return financialYearLabel();
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}
