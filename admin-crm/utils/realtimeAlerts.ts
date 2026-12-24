/**
 * Turns the three socket events that mean "a person should look at this" into one banner
 * each, and nothing else.
 *
 * Keeping the mapping here rather than in the component means the text, the destination
 * and the permission can be read and tested without a renderer. Nothing from the payload
 * is shown except a document reference: a recall carries a free-text reason, a complaint
 * carries a customer, and a banner is not the place for either.
 */
import type { SocketEventName } from './appEventNames';
import type { Permission } from './permissionKeys';

export const ALERT_EVENTS = ['recall_initiated', 'quality_alert', 'mfg_batch_released'] as const;

export type AlertEvent = (typeof ALERT_EVENTS)[number];

export type AlertTone = 'danger' | 'warning' | 'success';

export interface RealtimeAlert {
  /** Stable per document, so a repeat broadcast replaces rather than stacks. */
  key: string;
  title: string;
  body: string;
  tone: AlertTone;
  path: string;
  params?: Record<string, string>;
  actionLabel: string;
  permission: Permission;
}

/** Document references only reach the screen, and only in this shape. */
const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9/_.#-]{0,39}$/;

export function printableReference(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return REFERENCE.test(trimmed) ? trimmed : null;
}

function field(payload: unknown, key: string): unknown {
  return payload && typeof payload === 'object' ? (payload as Record<string, unknown>)[key] : undefined;
}

const QUALITY_REASONS: Record<string, string> = {
  customer_complaint_cluster: 'The same batch is behind more than one complaint.',
  label_reconciliation_discrepancy: 'A label reconciliation does not add up.',
};

export function alertForEvent(event: AlertEvent, payload: unknown): RealtimeAlert | null {
  if (event === 'recall_initiated') {
    const batchNo = printableReference(field(payload, 'batchNo'));
    const recallNo = printableReference(field(payload, 'recallNo'));
    const reference = [batchNo && `Batch ${batchNo}`, recallNo && `recall ${recallNo}`]
      .filter(Boolean)
      .join(' · ');
    return {
      key: `recall_initiated:${recallNo || batchNo || 'unknown'}`,
      title: 'Recall started',
      body: reference ? `${reference}. Recalls are listed under GMP and compliance.` : 'A recall was started. Recalls are listed under GMP and compliance.',
      tone: 'danger',
      path: '/compliance',
      actionLabel: 'Open recalls',
      permission: 'quality:view',
    };
  }

  if (event === 'quality_alert') {
    const batchNo = printableReference(field(payload, 'batchNo'));
    const type = field(payload, 'type');
    const reason = typeof type === 'string' ? QUALITY_REASONS[type] : undefined;
    const parts = [reason || 'A quality check needs a person to look at it.', batchNo && `Batch ${batchNo}.`]
      .filter(Boolean)
      .join(' ');
    return {
      key: `quality_alert:${batchNo || (typeof type === 'string' ? type : 'unknown')}`,
      title: 'Quality alert',
      body: parts,
      tone: 'warning',
      path: '/compliance',
      actionLabel: 'Open compliance',
      permission: 'quality:view',
    };
  }

  const batchNo = printableReference(field(payload, 'batchNo'));
  return {
    key: `mfg_batch_released:${batchNo || 'unknown'}`,
    title: 'Batch released',
    body: batchNo ? `Batch ${batchNo} passed QC and is released.` : 'A batch passed QC and is released.',
    tone: 'success',
    path: '/manufacturing',
    params: { tab: 'batches' },
    actionLabel: 'Open batch',
    permission: 'manufacturing:view',
  };
}

export function isAlertEvent(name: SocketEventName): name is AlertEvent {
  return (ALERT_EVENTS as readonly string[]).includes(name);
}
