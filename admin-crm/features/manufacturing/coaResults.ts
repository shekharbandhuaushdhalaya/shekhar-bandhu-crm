export const NOT_TESTED = 'Not tested';

/**
 * An unrecorded measurement prints as such. Substituting a plausible number
 * turns "the lab did not report this" into a measurement the certificate asserts.
 */
export const measured = (value: number | string | null | undefined, unit = ''): string =>
  value === null || value === undefined || value === '' ? NOT_TESTED : `${value}${unit}`;

/** A row is only PASS or FAIL when something was measured; otherwise it was not tested. */
export const verdict = (value: number | string | null | undefined, passed?: boolean): string =>
  value === null || value === undefined || value === '' ? 'NOT TESTED' : passed ? 'PASS' : 'FAIL';

export const verdictClass = (v: string): string =>
  v === 'PASS' ? 'verdict-pass' : v === 'FAIL' ? 'verdict-fail' : 'verdict-pending';

/** Preview rows carry one cell, so the verdict travels with the value. */
export const resultCell = (value: number | string | null | undefined, unit: string, passed?: boolean): string => {
  const v = verdict(value, passed);
  return v === 'NOT TESTED' ? NOT_TESTED : `${value}${unit} (${v})`;
};

/** The overall verdict is whatever QA recorded; it never defaults to an approval. */
export const overallVerdict = (overallResult?: string | null, status?: string | null): string =>
  overallResult || (status === 'rejected' ? 'REJECTED' : 'PENDING');
