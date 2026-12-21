// Crash reports from a phone or a browser, sent to this installation's own server so one
// webhook carries both kinds of error. The reporter never throws and never retries: a crash
// path that fails must not become a second crash.
import { Platform } from 'react-native';
import { API_BASE } from './api/core';

export interface CrashReport {
  name?: string;
  message: string;
  stack?: string;
  componentStack?: string;
  screen?: string;
  userId?: string;
}

export interface CrashReporterOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  /** A screen that crashes on every render would otherwise post on every render. */
  maxPerSession?: number;
  timeoutMs?: number;
  appVersion?: string;
  platform?: string;
  now?: () => number;
}

const CAPS = { message: 500, stack: 4000, componentStack: 4000, screen: 200, name: 120, userId: 64 };

function clip(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

export function sanitiseCrashReport(report: CrashReport): Record<string, string> | null {
  const message = clip(report?.message, CAPS.message);
  if (!message) return null;
  const body: Record<string, string> = { message };
  const name = clip(report.name, CAPS.name);
  const stack = clip(report.stack, CAPS.stack);
  const componentStack = clip(report.componentStack, CAPS.componentStack);
  const screen = clip(report.screen, CAPS.screen);
  const userId = clip(report.userId, CAPS.userId);
  if (name) body.name = name;
  if (stack) body.stack = stack;
  if (componentStack) body.componentStack = componentStack;
  if (screen) body.screen = screen;
  if (userId) body.userId = userId;
  return body;
}

export function createCrashReporter(options: CrashReporterOptions = {}) {
  const base = (options.baseUrl ?? API_BASE).replace(/\/$/, '');
  const send = options.fetchImpl ?? fetch;
  const limit = options.maxPerSession ?? 5;
  const timeoutMs = options.timeoutMs ?? 4000;
  let sent = 0;

  return async function reportCrash(report: CrashReport): Promise<boolean> {
    if (sent >= limit) return false;
    const body = sanitiseCrashReport(report);
    if (!body) return false;
    if (!base) return false;
    sent += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await send(`${base}/client-errors`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...body,
          platform: options.platform ?? (Platform?.OS ?? 'unknown'),
          ...(options.appVersion ? { appVersion: options.appVersion } : {}),
        }),
        signal: controller.signal,
      });
      return Boolean(response?.ok) || response?.status === 204;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  };
}

export const reportCrash = createCrashReporter();
