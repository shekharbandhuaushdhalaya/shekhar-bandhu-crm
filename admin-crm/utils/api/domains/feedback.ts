import type { ApiClient } from '../client';
import { API_BASE, createMutationKey } from '../core';

export type FeedbackCategory = 'bug' | 'idea' | 'question';
export type FeedbackSeverity = 'low' | 'medium' | 'high';
export type FeedbackStatus = 'open' | 'triaged' | 'resolved' | 'closed';

export interface FeedbackRecord {
  _id: string;
  screen: string;
  category: FeedbackCategory;
  severity: FeedbackSeverity;
  message: string;
  status: FeedbackStatus;
  reply?: string;
  createdAt: string;
}

export interface FeedbackInput {
  screen: string;
  category: FeedbackCategory;
  message: string;
  severity?: FeedbackSeverity;
}

export interface FeedbackPage {
  items: FeedbackRecord[];
  total: number;
}

export async function submitFeedback(this: ApiClient, input: FeedbackInput): Promise<FeedbackRecord> {
  const res = await this.request(`${API_BASE}/feedback`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`feedback-${input.category}`) },
    body: JSON.stringify(input),
  });
  return res.json();
}

export async function getFeedback(this: ApiClient, scope: 'mine' | 'all' = 'mine'): Promise<FeedbackPage> {
  const query = scope === 'all' ? '?scope=all' : '';
  const res = await this.request(`${API_BASE}/feedback${query}`);
  return res.json();
}

declare module '../client' {
  interface ApiClient {
    submitFeedback(input: FeedbackInput): Promise<FeedbackRecord>;
    getFeedback(scope?: 'mine' | 'all'): Promise<FeedbackPage>;
  }
}

export const feedbackMethods = {
  submitFeedback,
  getFeedback,
};
