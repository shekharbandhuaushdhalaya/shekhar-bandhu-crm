import type { ApiClient } from '../client';
import { API_BASE, createMutationKey } from '../core';
import type { ApprovalAction, ApprovalQueue, ApprovalQueueItem } from '../../approvalDecision';
import { buildDecisionBody } from '../../approvalDecision';

export async function getWorkspaceApprovalSummary(this: ApiClient): Promise<{ counts: Record<string, number>; generatedAt: string; partial: boolean }> {
  const res = await this.request(`${API_BASE}/workspace/approval-summary`);
  return res.json();
}

export async function getWorkspaceApprovals(this: ApiClient, options: { type?: string; limit?: number } = {}): Promise<ApprovalQueue> {
  const params = new URLSearchParams();
  if (options.type) params.set('type', options.type);
  if (options.limit) params.set('limit', String(options.limit));
  params.set('_cb', String(Date.now()));
  return (await this.request(`${API_BASE}/workspace/approvals?${params.toString()}`)).json();
}


/** Sends a decision to the owning domain endpoint; that endpoint enforces authority, maker-checker and audit. */
export async function decideApproval(this: ApiClient, item: ApprovalQueueItem, action: ApprovalAction, reason: string): Promise<unknown> {
  const res = await this.request(`${API_BASE}${action.path}`, {
    method: action.method,
    headers: { 'Idempotency-Key': createMutationKey(`approval-${item.sourceType}-${item.id}-${action.key}`) },
    body: JSON.stringify(buildDecisionBody(action, reason)),
  });
  return res.json();
}

declare module '../client' {
  interface ApiClient {
    getWorkspaceApprovalSummary(): Promise<{ counts: Record<string, number>; generatedAt: string; partial: boolean }>;
    getWorkspaceApprovals(options?: { type?: string; limit?: number }): Promise<ApprovalQueue>;
    decideApproval(item: ApprovalQueueItem, action: ApprovalAction, reason: string): Promise<unknown>;
  }
}

export const approvalsMethods = {
  getWorkspaceApprovalSummary,
  getWorkspaceApprovals,
  decideApproval,
};
