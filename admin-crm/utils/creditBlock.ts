import { label } from '../constants/creditControl';

export type CreditBlockReason = { code?: string; message?: string };

type CreditBlockError = {
  code?: string;
  message?: string;
  reasons?: CreditBlockReason[];
};

/** The server refuses a dispatch with CREDIT_BLOCKED; everything else keeps its own text. */
export function isCreditBlock(error: unknown): boolean {
  return (error as CreditBlockError | null)?.code === 'CREDIT_BLOCKED';
}

/**
 * What a person should read when a dispatch is held: the reasons the server gave, in the
 * order it gave them, under a plain heading. Falls back to the error text, then to the
 * caller's sentence, so a blocked dispatch never shows an empty message.
 */
export function creditBlockMessage(error: unknown, fallback: string): string {
  const failure = error as CreditBlockError | null;
  const reasons = (failure?.reasons ?? [])
    .map(reason => String(reason?.message ?? '').trim())
    .filter(Boolean);
  if (reasons.length) return `${label('blockedTitle')}: ${reasons.join(' ')}`;
  const message = String(failure?.message ?? '').trim();
  if (!message) return fallback;
  return failure?.code === 'CREDIT_BLOCKED' ? `${label('blockedTitle')}: ${message}` : message;
}
