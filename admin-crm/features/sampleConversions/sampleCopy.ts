import type {
  SampleConversionList,
  SampleConversionRecord,
  SampleConversionStatus,
} from '../../utils/api/domains/fieldforce';

/**
 * The words and arithmetic for sample conversions: samples handed to a doctor, and the
 * prescription that followed. Two facts keep this honest:
 *
 * 1. The server computes the conversion rate over *every* record the filter matched, converted or
 *    not, and returns that count as `total`; the screen repeats it rather than a friendlier
 *    denominator of its own — and never `records.length`, which is one page.
 * 2. `no_conversion` exists in the model's enum and no route ever sets it. The filter offers
 *    it because the server accepts it; a record that is not converted reads as pending.
 */

export const CONVERSION_STATUSES: { label: string; value: SampleConversionStatus }[] = [
  { label: 'Pending', value: 'pending' },
  { label: 'Converted', value: 'converted' },
  { label: 'No conversion', value: 'no_conversion' },
];

export function statusLabel(status: SampleConversionStatus | string): string {
  return CONVERSION_STATUSES.find((row) => row.value === status)?.label ?? 'Pending';
}

export function statusTone(status: SampleConversionStatus | string): 'success' | 'warning' | 'neutral' {
  if (status === 'converted') return 'success';
  if (status === 'no_conversion') return 'neutral';
  return 'warning';
}

const DAY = 24 * 60 * 60 * 1000;

/** How long ago the samples were handed over, counted in whole days. */
function daysSince(givenDate: string | Date, today: Date = new Date()): number {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const given = new Date(givenDate);
  const end = new Date(given.getFullYear(), given.getMonth(), given.getDate()).getTime();
  return Math.max(0, Math.round((start - end) / DAY));
}

/** "today", "yesterday", "12 days ago" — the interval a conversion is judged over. */
export function ageLabel(givenDate: string | Date, today: Date = new Date()): string {
  const days = daysSince(givenDate, today);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

/**
 * The headline: the rate the server computed, with the counts it computed it from, because a
 * rate without its denominator hides whether it is 1 of 2 or 40 of 80.
 */
export function headline(list: SampleConversionList | null, formatMoney: (value: number) => string): string {
  if (!list || !list.records.length) return 'No samples recorded for this filter';
  const rate = list.conversionRatePercent.toFixed(1);
  const converted = `${list.totalConverted} of ${list.total} converted`;
  const revenue = list.totalPrescriptionRevenue > 0
    ? `, ${formatMoney(list.totalPrescriptionRevenue)} in prescriptions`
    : '';
  return `${rate}% converted (${converted})${revenue}`;
}

/** A record's second line: product, quantity, how long ago it was handed over. */
export function describeRecord(record: SampleConversionRecord, today: Date = new Date()): string {
  const qty = `${record.samplesQtyGiven} ${record.samplesQtyGiven === 1 ? 'sample' : 'samples'}`;
  return [record.productName, qty, `given ${ageLabel(record.givenDate, today)}`].join(' · ');
}

export type SampleDraft = {
  mrId: string;
  mrName: string;
  doctorId: string;
  doctorName: string;
  productId: string;
  productName: string;
  samplesQty: string;
};

export function emptySampleDraft(): SampleDraft {
  return { mrId: '', mrName: '', doctorId: '', doctorName: '', productId: '', productName: '', samplesQty: '1' };
}

/** What still has to be filled in. The model refuses anything below one sample (`min: 1`). */
export function sampleProblem(draft: SampleDraft): string {
  if (!draft.mrId) return 'Choose the medical representative who handed the samples over.';
  if (!draft.doctorId) return 'Choose the doctor who received them.';
  if (!draft.productId) return 'Choose the product that was sampled.';
  const qty = Number(draft.samplesQty);
  if (!Number.isFinite(qty) || qty < 1) return 'Enter a sample quantity of at least one.';
  return '';
}

export function toSampleInput(draft: SampleDraft) {
  return {
    mrId: draft.mrId,
    mrName: draft.mrName,
    doctorId: draft.doctorId,
    doctorName: draft.doctorName,
    productId: draft.productId,
    productName: draft.productName,
    samplesQtyGiven: Number(draft.samplesQty),
  };
}

/**
 * What the conversion form still needs. The server defaults the value to zero and still marks
 * the record converted, so the form requires a positive value: a conversion worth nothing
 * cannot be told apart from a record nobody finished filling in.
 */
export function convertProblem(amount: string): string {
  if (amount.trim() === '') return 'Enter the prescription value. A conversion of nothing cannot be told apart from an unfinished record.';
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) return 'Enter the prescription value as a number above zero.';
  return '';
}
