import type { ApiClient } from '../client';
import { API_BASE, createMutationKey } from '../core';
import type {
  BalanceSheet,
  GstLedgerSummary,
  JournalDraft,
  JournalEntry,
  JournalEntryQuery,
  LedgerAccount,
  LedgerAccountType,
  LedgerPeriod,
  OpeningBalanceDraftLine,
  OpeningBalanceResult,
  OpeningBalances,
  ProfitAndLoss,
  Reconciliation,
  TrialBalance,
  UnpostedDocument,
} from '../types';

function rangeQuery(from?: string, to?: string, extra?: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  for (const [key, value] of Object.entries(extra || {})) {
    if (value !== undefined && value !== '') params.set(key, value);
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

export async function getLedgerAccounts(this: ApiClient, type?: LedgerAccountType): Promise<LedgerAccount[]> {
  const res = await this.request(`${API_BASE}/accounting/accounts${rangeQuery(undefined, undefined, { type })}`);
  const payload = await res.json();
  return Array.isArray(payload?.accounts) ? payload.accounts : [];
}

export async function getTrialBalance(this: ApiClient, from?: string, to?: string): Promise<TrialBalance> {
  return (await this.request(`${API_BASE}/accounting/trial-balance${rangeQuery(from, to)}`)).json();
}

export async function getProfitAndLoss(this: ApiClient, from?: string, to?: string): Promise<ProfitAndLoss> {
  return (await this.request(`${API_BASE}/accounting/profit-and-loss${rangeQuery(from, to)}`)).json();
}

export async function getBalanceSheet(this: ApiClient, asOf?: string): Promise<BalanceSheet> {
  return (await this.request(`${API_BASE}/accounting/balance-sheet${rangeQuery(undefined, undefined, { asOf })}`)).json();
}

export async function getLedgerGstSummary(this: ApiClient, from?: string, to?: string): Promise<GstLedgerSummary> {
  return (await this.request(`${API_BASE}/accounting/gst-summary${rangeQuery(from, to)}`)).json();
}

export async function getJournalEntries(this: ApiClient, query: JournalEntryQuery = {}): Promise<JournalEntry[]> {
  const res = await this.request(`${API_BASE}/accounting/journal-entries${rangeQuery(query.from, query.to, {
    sourceType: query.sourceType,
    accountCode: query.accountCode,
    limit: query.limit ? String(query.limit) : undefined,
  })}`);
  const payload = await res.json();
  return Array.isArray(payload?.entries) ? payload.entries : [];
}

export async function postJournalEntry(this: ApiClient, draft: JournalDraft): Promise<JournalEntry> {
  const res = await this.request(`${API_BASE}/accounting/journal-entries`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`journal-${draft.reference || draft.date}-${draft.lines.length}`) },
    body: JSON.stringify(draft),
  });
  return res.json();
}

export async function reverseJournalEntry(this: ApiClient, entryId: string, reason: string): Promise<JournalEntry> {
  const res = await this.request(`${API_BASE}/accounting/journal-entries/${encodeURIComponent(entryId)}/reverse`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`journal-reverse-${entryId}`) },
    body: JSON.stringify({ reason }),
  });
  return res.json();
}

export async function getLedgerPeriod(this: ApiClient): Promise<LedgerPeriod> {
  return (await this.request(`${API_BASE}/accounting/period`)).json();
}

export async function lockLedgerPeriod(this: ApiClient, through: string, note?: string): Promise<LedgerPeriod> {
  const res = await this.request(`${API_BASE}/accounting/period/lock`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`ledger-lock-${through}`) },
    body: JSON.stringify({ through, note }),
  });
  const payload = await res.json();
  return { ...payload, closes: payload?.closes || [] };
}

export async function closeFiscalYear(this: ApiClient, body: { through: string; label: string; note?: string }): Promise<{ label: string; through: string; netProfitMinor: number; entry: JournalEntry; lockedThrough: string }> {
  const res = await this.request(`${API_BASE}/accounting/period/close`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`ledger-close-${body.label}`) },
    body: JSON.stringify(body),
  });
  return res.json();
}

export async function reopenFiscalYear(this: ApiClient, body: { label: string; reason: string }): Promise<{ label: string; reversal: JournalEntry; lockedThrough: string | null }> {
  const res = await this.request(`${API_BASE}/accounting/period/reopen`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`ledger-reopen-${body.label}`) },
    body: JSON.stringify(body),
  });
  return res.json();
}

declare module '../client' {
  interface ApiClient {
    getLedgerAccounts(type?: LedgerAccountType): Promise<LedgerAccount[]>;
    getTrialBalance(from?: string, to?: string): Promise<TrialBalance>;
    getProfitAndLoss(from?: string, to?: string): Promise<ProfitAndLoss>;
    getBalanceSheet(asOf?: string): Promise<BalanceSheet>;
    getLedgerGstSummary(from?: string, to?: string): Promise<GstLedgerSummary>;
    getJournalEntries(query?: JournalEntryQuery): Promise<JournalEntry[]>;
    postJournalEntry(draft: JournalDraft): Promise<JournalEntry>;
    reverseJournalEntry(entryId: string, reason: string): Promise<JournalEntry>;
    getReconciliation(from?: string, to?: string): Promise<Reconciliation>;
    getOpeningBalances(): Promise<OpeningBalances>;
    setOpeningBalances(body: { asOf: string; lines: OpeningBalanceDraftLine[]; replace?: boolean }): Promise<OpeningBalanceResult>;
    getUnpostedDocuments(from?: string, to?: string, limit?: number): Promise<{ total: number; documents: UnpostedDocument[]; truncated: boolean }>;
    getLedgerPeriod(): Promise<LedgerPeriod>;
    lockLedgerPeriod(through: string, note?: string): Promise<LedgerPeriod>;
    closeFiscalYear(body: { through: string; label: string; note?: string }): Promise<{ label: string; through: string; netProfitMinor: number; entry: JournalEntry; lockedThrough: string }>;
    reopenFiscalYear(body: { label: string; reason: string }): Promise<{ label: string; reversal: JournalEntry; lockedThrough: string | null }>;
  }
}

export async function getReconciliation(this: ApiClient, from?: string, to?: string): Promise<Reconciliation> {
  return (await this.request(`${API_BASE}/accounting/reconciliation${rangeQuery(from, to)}`)).json();
}

export async function getUnpostedDocuments(
  this: ApiClient,
  from?: string,
  to?: string,
  limit?: number,
): Promise<{ total: number; documents: UnpostedDocument[]; truncated: boolean }> {
  return (await this.request(`${API_BASE}/accounting/unposted${rangeQuery(from, to, { limit: limit ? String(limit) : undefined })}`)).json();
}

export async function getOpeningBalances(this: ApiClient): Promise<OpeningBalances> {
  return (await this.request(`${API_BASE}/accounting/opening-balances`)).json();
}

export async function setOpeningBalances(
  this: ApiClient,
  body: { asOf: string; lines: OpeningBalanceDraftLine[]; replace?: boolean },
): Promise<OpeningBalanceResult> {
  const res = await this.request(`${API_BASE}/accounting/opening-balances`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

export const accountingMethods = {
  getLedgerAccounts,
  getTrialBalance,
  getProfitAndLoss,
  getBalanceSheet,
  getLedgerGstSummary,
  getJournalEntries,
  postJournalEntry,
  reverseJournalEntry,
  getReconciliation,
  getUnpostedDocuments,
  getOpeningBalances,
  setOpeningBalances,
  getLedgerPeriod,
  lockLedgerPeriod,
  closeFiscalYear,
  reopenFiscalYear,
};
