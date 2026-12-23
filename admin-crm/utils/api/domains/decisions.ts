import type { ApiClient } from '../client';
import { API_BASE, createMutationKey } from '../core';
import { toPage, toRows, type NormalizedPage } from '../../listEnvelope';

export type DecisionPolicyBand = {
  minAmount: number;
  maxAmount: number | null;
  approverRoles: string[];
  mode: 'any' | 'all';
};

export type DecisionPolicy = {
  _id: string;
  name: string;
  subjectType: string;
  description?: string;
  isActive: boolean;
  bands: DecisionPolicyBand[];
  autoApprove?: { enabled: boolean; maxAmount: number };
  escalation?: { afterHours: number; role: string };
  fourEyes?: boolean;
};

export type DecisionPolicyDraft = Omit<DecisionPolicy, '_id' | 'isActive'> & { isActive?: boolean };

export async function getDecisionPolicies(this: ApiClient, subjectType?: string): Promise<DecisionPolicy[]> {
  const params = new URLSearchParams();
  if (subjectType) params.set('subjectType', subjectType);
  params.set('_cb', String(Date.now()));
  return (await this.request(`${API_BASE}/decisions/policies?${params.toString()}`)).json();
}

export type AutoApprovedSummary = {
  since: string;
  count: number;
  amount: number;
  byType: { type: string; count: number; amount: number }[];
  byPolicy: { policyId: string | null; count: number; amount: number }[];
  recent: {
    _id: string;
    type: string;
    subjectLabel: string;
    amount: number;
    currency: string;
    policyId: string | null;
    decidedAt: string;
  }[];
};

export async function getAutoApprovedSummary(this: ApiClient, days = 30): Promise<AutoApprovedSummary> {
  return (await this.request(`${API_BASE}/decisions/auto-approved/summary?days=${days}`)).json();
}

export type StockDisposalDecision = {
  _id: string;
  type: string;
  status: string;
  subjectModel: string;
  subjectId: string;
  subjectLabel: string;
  amount: number;
  currency: string;
  evidence: { batchNo?: string; qtyBoxes?: number; expiryDate?: string; daysLeft?: number; warehouseName?: string; options?: string[] };
  execution?: { at?: string | null; byName?: string; qtyBoxes?: number | null; movementReference?: string; reason?: string; witnessName?: string };
  createdAt: string;
};

export type DecisionRow = {
  _id: string;
  type: string;
  status: string;
  subjectModel: string;
  subjectId: string;
  subjectLabel: string;
  amount: number;
  currency: string;
  dueAt?: string | null;
  createdAt: string;
  currentStep: number;
  steps: { order: number; role: string | null; status: string }[];
  evidence: Record<string, unknown>;
};

export type DecisionPage = NormalizedPage<DecisionRow>;

// Without a page the endpoint answers a bare array, which is what the small callers want.
// A caller that pages gets the envelope, including `total`, so it can tell the reader how
// many requests are waiting rather than showing a hundred and stopping.
export async function listDecisions(
  this: ApiClient,
  status: string,
  pagination?: { page: number; limit: number },
): Promise<DecisionRow[] | DecisionPage> {
  const params = new URLSearchParams({ status });
  params.set('limit', String(pagination ? pagination.limit : 100));
  if (pagination) params.set('page', String(pagination.page));
  const payload = await (await this.request(`${API_BASE}/decisions?${params.toString()}`)).json();
  if (!pagination) return toRows<DecisionRow>(payload);
  return toPage<DecisionRow>(payload, pagination.page, pagination.limit);
}

export async function listDisposals(this: ApiClient, status: string, limit = 50): Promise<StockDisposalDecision[]> {
  const params = new URLSearchParams({ status, type: 'stock_disposal', limit: String(limit) });
  return (await this.request(`${API_BASE}/decisions?${params.toString()}`)).json();
}

export async function decideDecision(this: ApiClient, id: string, outcome: 'approve' | 'reject', comment: string): Promise<unknown> {
  const res = await this.request(`${API_BASE}/decisions/${id}/decide`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`disposal-${outcome}-${id}`) },
    body: JSON.stringify({ outcome, comment }),
  });
  return res.json();
}

export async function cancelDecision(this: ApiClient, id: string, reason: string): Promise<unknown> {
  const res = await this.request(`${API_BASE}/decisions/${id}/cancel`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`decision-cancel-${id}`) },
    body: JSON.stringify({ reason }),
  });
  return res.json();
}

export async function executeDisposal(this: ApiClient, id: string, body: { qtyBoxes?: number; reason?: string; witnessName?: string }): Promise<unknown> {
  const res = await this.request(`${API_BASE}/decisions/${id}/dispose`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`disposal-execute-${id}`) },
    body: JSON.stringify(body),
  });
  return res.json();
}

export async function createDecisionPolicy(this: ApiClient, body: DecisionPolicyDraft): Promise<DecisionPolicy> {
  const res = await this.request(`${API_BASE}/decisions/policies`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`decision-policy-${body.subjectType}-${body.name}`) },
    body: JSON.stringify(body),
  });
  return res.json();
}

export async function updateDecisionPolicy(this: ApiClient, id: string, body: Partial<DecisionPolicyDraft>): Promise<DecisionPolicy> {
  const res = await this.request(`${API_BASE}/decisions/policies/${id}`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey(`decision-policy-update-${id}`) },
    body: JSON.stringify(body),
  });
  return res.json();
}

declare module '../client' {
  interface ApiClient {
    getDecisionPolicies(subjectType?: string): Promise<DecisionPolicy[]>;
    getAutoApprovedSummary(days?: number): Promise<AutoApprovedSummary>;
    listDisposals(status: string, limit?: number): Promise<StockDisposalDecision[]>;
    listDecisions(status: string, pagination?: { page: number; limit: number }): Promise<DecisionRow[] | DecisionPage>;
    decideDecision(id: string, outcome: 'approve' | 'reject', comment: string): Promise<unknown>;
    executeDisposal(id: string, body: { qtyBoxes?: number; reason?: string; witnessName?: string }): Promise<unknown>;
    cancelDecision(id: string, reason: string): Promise<unknown>;
    createDecisionPolicy(body: DecisionPolicyDraft): Promise<DecisionPolicy>;
    updateDecisionPolicy(id: string, body: Partial<DecisionPolicyDraft>): Promise<DecisionPolicy>;
  }
}

export const decisionMethods = {
  getDecisionPolicies,
  getAutoApprovedSummary,
  listDisposals,
  listDecisions,
  decideDecision,
  executeDisposal,
  cancelDecision,
  createDecisionPolicy,
  updateDecisionPolicy,
};
