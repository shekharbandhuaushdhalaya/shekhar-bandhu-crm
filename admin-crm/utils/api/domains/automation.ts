import type { ApiClient } from '../client';
import { API_BASE, createMutationKey } from '../core';

export type AutomationRuleConfig = Record<string, number | string[] | undefined>;

export type AutomationConfigField = {
  key: string;
  label: string;
  kind: 'integer' | 'number';
};

/** One thing that must be true before the rule is switched on, and what breaks without it. */
export type AutomationPrerequisite = {
  need: string;
  because: string;
};

export type AutomationRule = {
  type: string;
  label: string;
  description: string;
  subjectType: string;
  /** The queue entry it creates, in plain words: 'a collection request'. */
  raises: string;
  /** What one nightly pass reads and what it produces. */
  whenItRuns: string;
  prerequisites: AutomationPrerequisite[];
  enabled: boolean;
  config: AutomationRuleConfig;
  configFields: AutomationConfigField[];
  lastRunAt: string | null;
  lastRunSummary: {
    examined: number;
    raised: number;
    skippedOpen: number;
    skippedNoStock: number;
  } | null;
};

export type AutomationRunResult = {
  type: string;
  examined: number;
  raised: number;
  skippedOpen: number;
  skippedNoStock: number;
};

export async function getAutomationRules(this: ApiClient): Promise<AutomationRule[]> {
  return (await this.request(`${API_BASE}/automation/rules?_cb=${Date.now()}`)).json();
}

export async function updateAutomationRule(
  this: ApiClient,
  type: string,
  body: { enabled?: boolean; config?: AutomationRuleConfig },
): Promise<AutomationRule> {
  const res = await this.request(`${API_BASE}/automation/rules/${type}`, {
    method: 'PATCH',
    headers: { 'Idempotency-Key': createMutationKey(`automation-rule-${type}`) },
    body: JSON.stringify(body),
  });
  return res.json();
}

export async function runAutomationRule(this: ApiClient, type: string): Promise<AutomationRunResult> {
  const res = await this.request(`${API_BASE}/automation/rules/${type}/run`, {
    method: 'POST',
    headers: { 'Idempotency-Key': createMutationKey(`automation-run-${type}`) },
    body: JSON.stringify({}),
  });
  return res.json();
}

declare module '../client' {
  interface ApiClient {
    getAutomationRules(): Promise<AutomationRule[]>;
    updateAutomationRule(type: string, body: { enabled?: boolean; config?: AutomationRuleConfig }): Promise<AutomationRule>;
    runAutomationRule(type: string): Promise<AutomationRunResult>;
  }
}

export const automationMethods = {
  getAutomationRules,
  updateAutomationRule,
  runAutomationRule,
};
