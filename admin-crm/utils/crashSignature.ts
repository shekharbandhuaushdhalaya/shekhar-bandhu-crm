/**
 * The identity of a crash for grouping: what we would fix, not which session saw it.
 *
 * The message is included because two errors with the same name and frame but different
 * messages are different bugs; the screen is included because the same failure in two
 * screens is two bugs to a reader of the report.
 */

export interface SignatureInput {
  name?: string;
  message?: string;
  stack?: string;
  screen?: string;
}

const MAX_PART = 80;

function firstFrame(stack: string | undefined): string {
  if (!stack) return '';
  for (const raw of stack.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (/^(at\s|@|\w+@)/.test(line)) {
      // Line and column are dropped: a build can renumber them without changing the bug.
      return line.replace(/:\d+:\d+\)?$/, ')').slice(0, MAX_PART);
    }
  }
  return '';
}

function clip(value: string | undefined): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, MAX_PART);
}

export function signatureOf(input: SignatureInput): string {
  const name = clip(input.name) || 'Error';
  const message = clip(input.message);
  const frame = firstFrame(input.stack);
  const screen = clip(input.screen);
  return [name, message, frame, screen].filter(Boolean).join(' | ');
}
