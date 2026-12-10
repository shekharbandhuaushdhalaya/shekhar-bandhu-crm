export type ApprovalAction = {
  key: string;
  label: string;
  method: 'PATCH' | 'POST';
  /** Path relative to the API base, e.g. /orders/123/approve. */
  path: string;
  fixedBody?: Record<string, unknown>;
  /** Body field that carries the reviewer's reason, when the domain endpoint needs one. */
  reasonField?: string;
  /** Some endpoints also require the same text in a second field. */
  mirrorReasonTo?: string;
  minReasonLength?: number;
};

export type ApprovalQueueItem = {
  sourceType: string;
  sourceLabel: string;
  id: string;
  reference: string;
  title: string;
  subtitle?: string;
  amount?: number | null;
  requestedBy?: string;
  requestedAt?: string | null;
  version: string | null;
  canDecide: boolean;
  blockedReason: string | null;
  route: string;
  actions: ApprovalAction[];
};

export type ApprovalQueue = {
  items: ApprovalQueueItem[];
  sources: { type: string; label: string; total: number | null; returned: number; truncated: boolean; unavailable: boolean }[];
  partial: boolean;
  generatedAt: string;
};

/** Returns the reason text problem for an action, or null when the input is acceptable. */
export function reasonProblem(action: ApprovalAction, reason: string): string | null {
  if (!action.reasonField) return null;
  const min = action.minReasonLength ?? 1;
  const trimmed = reason.trim();
  if (trimmed.length < min) {
    return min === 1 ? 'A reason is required.' : `Enter at least ${min} characters.`;
  }
  return null;
}

/** Builds the request body for the domain endpoint. Throws if the reason is not acceptable. */
export function buildDecisionBody(action: ApprovalAction, reason: string): Record<string, unknown> {
  const problem = reasonProblem(action, reason);
  if (problem) throw new Error(problem);
  const body: Record<string, unknown> = { ...(action.fixedBody || {}) };
  if (action.reasonField) {
    const trimmed = reason.trim();
    body[action.reasonField] = trimmed;
    if (action.mirrorReasonTo) body[action.mirrorReasonTo] = trimmed;
  }
  return body;
}
