import type { ApiClient } from '../client';
import { API_BASE, createMutationKey } from '../core';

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
    createDecisionPolicy(body: DecisionPolicyDraft): Promise<DecisionPolicy>;
    updateDecisionPolicy(id: string, body: Partial<DecisionPolicyDraft>): Promise<DecisionPolicy>;
  }
}

export const decisionMethods = {
  getDecisionPolicies,
  getAutoApprovedSummary,
  createDecisionPolicy,
  updateDecisionPolicy,
};
