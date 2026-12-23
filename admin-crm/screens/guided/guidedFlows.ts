/**
 * The guided flow the simple home offers, as plain data and plain functions.
 *
 * The screens render what these functions answer: one question at a time, in the
 * reader's language, and the same draft produces the same request every time. Keeping
 * the questions and the request shape here, away from React Native, is what lets the
 * test drive a whole flow without a phone.
 *
 * A bill is not here. The server refuses a sale invoice that no finalized challan
 * produced, and refuses a sale challan with no sales order behind it, so the bill
 * button opens the real sale screen instead of asking four questions that end in a 400.
 */
export type GuidedFlowKey = 'money-received';

/** `party` is a customer picked by id: the payments route refuses a name with no id. */
export type GuidedFieldKind = 'text' | 'number' | 'choice' | 'party';

export interface GuidedChoice {
  value: string;
  en: string;
  hi: string;
}

export interface GuidedField {
  key: string;
  en: string;
  hi: string;
  kind: GuidedFieldKind;
  options?: GuidedChoice[];
}

export interface GuidedFlow {
  en: string;
  hi: string;
  saveEn: string;
  saveHi: string;
  fields: GuidedField[];
}

export type GuidedDraft = Record<string, string>;

const PAYMENT_METHODS: GuidedChoice[] = [
  { value: 'Cash', en: 'Cash', hi: 'नकद' },
  { value: 'UPI', en: 'UPI', hi: 'UPI' },
  { value: 'Bank Transfer', en: 'Bank transfer', hi: 'बैंक ट्रांसफर' },
  { value: 'Cheque', en: 'Cheque', hi: 'चेक' },
];

export const GUIDED_FLOWS: Record<GuidedFlowKey, GuidedFlow> = {
  'money-received': {
    en: 'Money received',
    hi: 'पैसे मिले',
    saveEn: 'Save receipt',
    saveHi: 'रसीद सहेजें',
    fields: [
      { key: 'partyId', en: 'Who paid?', hi: 'किसने दिया?', kind: 'party' },
      { key: 'amount', en: 'How much?', hi: 'कितने पैसे?', kind: 'number' },
      { key: 'paymentMethod', en: 'How did they pay?', hi: 'कैसे दिए?', kind: 'choice', options: PAYMENT_METHODS },
    ],
  },
};

export function flowFor(key: GuidedFlowKey): GuidedFlow {
  return GUIDED_FLOWS[key];
}

/** A choice field starts on its first option; the rest start empty. */
export function createDraft(key: GuidedFlowKey): GuidedDraft {
  const draft: GuidedDraft = {};
  for (const field of flowFor(key).fields) {
    draft[field.key] = field.kind === 'choice' && field.options?.length ? field.options[0].value : '';
  }
  return draft;
}

export function setDraftField(draft: GuidedDraft, field: string, value: string): GuidedDraft {
  return { ...draft, [field]: value };
}

export function isFieldAnswered(field: GuidedField, draft: GuidedDraft): boolean {
  const value = (draft[field.key] ?? '').trim();
  if (!value) return false;
  if (field.kind === 'number') {
    const number = Number(value);
    return Number.isFinite(number) && number > 0;
  }
  return true;
}

/** The question to ask next: the first one still unanswered, or null when done. */
export function nextField(key: GuidedFlowKey, draft: GuidedDraft): GuidedField | null {
  return flowFor(key).fields.find(field => !isFieldAnswered(field, draft)) ?? null;
}

export function answeredCount(key: GuidedFlowKey, draft: GuidedDraft): number {
  return flowFor(key).fields.filter(field => isFieldAnswered(field, draft)).length;
}

export function canSubmit(key: GuidedFlowKey, draft: GuidedDraft): boolean {
  return nextField(key, draft) === null;
}

/** The fields `POST /api/payments` reads. `partyId` is what makes the receipt save. */
export interface PaymentRequest {
  type: 'receive';
  partyType: 'Customer';
  partyId: string;
  partyName: string;
  amount: number;
  mode: 'regular';
  paymentMethod: 'Cash' | 'Bank Transfer' | 'Cheque' | 'UPI';
  date: string;
}

export interface GuidedRequest {
  resource: 'payment';
  payload: PaymentRequest;
}

/**
 * The request a finished draft becomes. Totals are the server's job: the flow sends
 * the quantity and the rate and nothing else, so no amount is computed twice.
 */
export function toRequest(key: GuidedFlowKey, draft: GuidedDraft, now: Date = new Date()): GuidedRequest {
  if (!canSubmit(key, draft)) {
    const missing = nextField(key, draft);
    throw new Error(`Guided flow ${key} is missing ${missing ? missing.key : 'a field'}`);
  }
  return {
    resource: 'payment',
    payload: {
      type: 'receive',
      partyType: 'Customer',
      partyId: (draft.partyId ?? '').trim(),
      partyName: (draft.partyName ?? '').trim(),
      amount: Number(draft.amount),
      mode: 'regular',
      paymentMethod: draft.paymentMethod as PaymentRequest['paymentMethod'],
      date: now.toISOString().slice(0, 10),
    },
  };
}

/** What the summary row shows for a field: a picked customer reads as their name. */
export function displayValue(field: GuidedField, draft: GuidedDraft): string {
  if (field.kind === 'party') return (draft.partyName ?? '').trim() || (draft[field.key] ?? '');
  return draft[field.key] ?? '';
}
