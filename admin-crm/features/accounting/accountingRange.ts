/**
 * The books are read over a window, and the window is always one of four the owner
 * thinks in: this month, the last three months, the fiscal year, or everything.
 */
export type BooksRangePreset = 'month' | 'quarter' | 'fiscalYear' | 'all';

export type BooksRange = { from?: string; to?: string; label: string };

const pad = (value: number) => String(value).padStart(2, '0');
const iso = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** The Indian fiscal year runs April to March, so January belongs to the year before. */
function fiscalYearStart(year: number, monthIndex: number): number {
  return monthIndex >= 3 ? year : year - 1;
}

export function resolveBooksRange(preset: BooksRangePreset, now: Date = new Date()): BooksRange {
  const year = now.getFullYear();
  const month = now.getMonth();
  if (preset === 'month') {
    return { from: iso(new Date(year, month, 1)), to: iso(new Date(year, month + 1, 0)), label: 'This month' };
  }
  if (preset === 'quarter') {
    return { from: iso(new Date(year, month - 2, 1)), to: iso(new Date(year, month + 1, 0)), label: 'Last 3 months' };
  }
  if (preset === 'fiscalYear') {
    const start = fiscalYearStart(year, month);
    const end = start + 1;
    return {
      from: iso(new Date(start, 3, 1)),
      to: iso(new Date(end, 2, 31)),
      label: `FY ${start}-${String(end % 100).padStart(2, '0')}`,
    };
  }
  return { from: undefined, to: undefined, label: 'All time' };
}

export const BOOKS_RANGE_PRESETS: { id: BooksRangePreset; label: string }[] = [
  { id: 'month', label: 'This month' },
  { id: 'quarter', label: 'Last 3 months' },
  { id: 'fiscalYear', label: 'This FY' },
  { id: 'all', label: 'All time' },
];
