/**
 * Crashes that never reach the error boundary: a throw inside a press handler, a rejected
 * promise, a script error on web. React Native and the browser each have one place to hear
 * about them, and neither is wired by default.
 *
 * The environment is injected so this can be tested without faking a global.
 */

import type { CrashReport } from './crashReporter';

interface ErrorUtilsLike {
  setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
  getGlobalHandler?: () => ((error: unknown, isFatal?: boolean) => void) | undefined;
}

interface WindowLike {
  addEventListener?: (type: string, listener: (event: never) => void) => void;
  removeEventListener?: (type: string, listener: (event: never) => void) => void;
}

export interface HandlerEnvironment {
  errorUtils?: ErrorUtilsLike;
  window?: WindowLike;
  onError: (report: CrashReport) => void;
  screen?: () => string | undefined;
}

function toReport(error: unknown, screen?: string): CrashReport {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message || 'Error with no message',
      stack: error.stack,
      screen,
    };
  }
  const message = typeof error === 'string' ? error : 'Non-error thrown';
  return { name: 'NonErrorThrown', message, screen };
}

/** Returns the teardown; installing twice without it would double every report. */
export function installGlobalErrorHandlers(env: HandlerEnvironment): () => void {
  const report = (error: unknown) => env.onError(toReport(error, env.screen?.()));
  const teardowns: Array<() => void> = [];

  const previous = env.errorUtils?.getGlobalHandler?.();
  if (env.errorUtils?.setGlobalHandler) {
    env.errorUtils.setGlobalHandler(error => report(error));
    teardowns.push(() => env.errorUtils?.setGlobalHandler?.(previous ?? (() => {})));
  }

  const onError = (event: never) => report((event as unknown as { error?: unknown })?.error ?? event);
  const onRejection = (event: never) => report((event as unknown as { reason?: unknown })?.reason ?? event);

  if (env.window?.addEventListener) {
    env.window.addEventListener('error', onError);
    env.window.addEventListener('unhandledrejection', onRejection);
    teardowns.push(() => {
      env.window?.removeEventListener?.('error', onError);
      env.window?.removeEventListener?.('unhandledrejection', onRejection);
    });
  }

  return () => { for (const teardown of teardowns) teardown(); };
}
