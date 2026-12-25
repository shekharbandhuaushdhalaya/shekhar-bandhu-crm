/**
 * The only place the client is allowed to write to the console.
 *
 * Two rules: a value that could be a credential is redacted before it is printed, and an
 * error is also sent to the crash reporter, because a caught error that only reaches the
 * console of a phone nobody is holding is a bug report that never arrives.
 *
 * The reporter is injected at the root layout rather than imported: the transport modules
 * import this logger, and the reporter imports the transport, so a static import is a cycle.
 */

import { redact, REDACTED } from './logRedaction';
import { signatureOf } from './crashSignature';
import type { CrashReport } from './crashReporter';

export interface LogContext {
  screen?: string;
  extra?: Record<string, unknown>;
}

export type CrashForwarder = (report: CrashReport) => Promise<boolean>;

let forwarder: CrashForwarder | null = null;

/** Called once, from the root layout, with the real reporter. */
export function setCrashForwarder(next: CrashForwarder | null) { forwarder = next; }

function describe(value: unknown): string {
  if (value instanceof Error) return value.message || value.name || 'Error';
  if (typeof value === 'string') return value;
  try { return JSON.stringify(redact(value)); } catch { return REDACTED; }
}

function stackOf(value: unknown): string | undefined {
  if (value instanceof Error && typeof value.stack === 'string') return value.stack;
  return undefined;
}

function forward(value: unknown, context: LogContext | undefined) {
  if (!forwarder) return;
  const report: CrashReport = {
    name: value instanceof Error ? value.name : 'ClientLog',
    message: describe(value),
    stack: stackOf(value),
    screen: context?.screen,
  };
  try {
    void forwarder({ ...report, signature: signatureOf(report) });
  } catch {
    // A logger that throws is worse than a log line that is lost.
  }
}

function isContext(value: unknown): value is LogContext {
  if (!value || typeof value !== 'object' || value instanceof Error) return false;
  return 'screen' in value || 'extra' in value;
}

/**
 * Call sites were written against `console`, so both shapes arrive: `error(err)` and
 * `error('failed to load', err)`. The Error, wherever it is, is what gets reported; every
 * argument is what gets printed.
 */
function primaryError(args: unknown[]): unknown {
  return args.find(arg => arg instanceof Error) ?? args[0];
}

export const logger = {
  debug(...args: unknown[]) {
    if (typeof __DEV__ !== 'undefined' && !__DEV__) return;
    console.log(...args.map(arg => redact(arg)));
  },
  warn(...args: unknown[]) {
    console.warn(...args.map(arg => (isContext(arg) ? redact(arg) : describe(arg))));
    forward(primaryError(args), args.find(isContext));
  },
  error(...args: unknown[]) {
    console.error(...args.map(arg => (isContext(arg) ? redact(arg) : describe(arg))));
    forward(primaryError(args), args.find(isContext));
  },
  /** A fixed console label with the error kept out of it, for reports that may carry PII. */
  report(value: unknown, options: { label: string; screen?: string; extra?: Record<string, unknown> }) {
    console.error(options.label, redact(options.extra ?? {}));
    forward(value, { screen: options.screen, extra: options.extra });
  },
};
