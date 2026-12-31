const LOCALE = 'en-IN';
const CURRENCY_SYMBOL = '₹';
const EMPTY = '—';

export type MoneyOptions = {
  minDecimals?: number;
  maxDecimals?: number;
  symbol?: string;
};

type DateStyle =
  | 'numeric'
  | 'day'
  | 'dayNumeric'
  | 'dayShortYear'
  | 'long'
  | 'shortDay'
  | 'monthYear'
  | 'weekday'
  | 'longWeekday'
  | 'dateTime'
  | 'dateTimeShort'
  | 'time';

const DATE_OPTIONS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  numeric: { day: '2-digit', month: '2-digit', year: 'numeric' },
  day: { day: '2-digit', month: 'short', year: 'numeric' },
  dayNumeric: { day: 'numeric', month: 'short', year: 'numeric' },
  dayShortYear: { day: 'numeric', month: 'short', year: '2-digit' },
  long: { day: 'numeric', month: 'long', year: 'numeric' },
  shortDay: { day: 'numeric', month: 'short' },
  monthYear: { month: 'short', year: 'numeric' },
  weekday: { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' },
  longWeekday: { weekday: 'long', day: 'numeric', month: 'long' },
  dateTime: { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' },
  dateTimeShort: { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' },
  time: { hour: '2-digit', minute: '2-digit' },
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function toDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Sign goes before the symbol (-₹250.00), as Indian ledgers print it. */
function withSymbol(value: number, digits: string, symbol: string): string {
  const sign = value < 0 ? '-' : '';
  return `${sign}${symbol}${digits.replace('-', '')}`;
}

/**
 * The ledger keeps money in integer paise so no rounding drift accumulates; every
 * screen that prints it has to cross back into rupees first.
 */
export function fromMinor(minor: number | null | undefined): number {
  return isFiniteNumber(minor) ? minor / 100 : 0;
}

/** Money for tables and totals: two decimals by default, Indian digit grouping. */
export function formatMoney(value: number | null | undefined, options: MoneyOptions = {}): string {
  if (!isFiniteNumber(value)) return EMPTY;
  const { minDecimals = 2, maxDecimals = 2, symbol = CURRENCY_SYMBOL } = options;
  const digits = Math.abs(value).toLocaleString(LOCALE, {
    minimumFractionDigits: minDecimals,
    maximumFractionDigits: maxDecimals,
  });
  return withSymbol(value, digits, symbol);
}

/** Money where trailing decimals are noise (chips, axis labels); keeps the raw scale. */
export function formatMoneyAuto(value: number | null | undefined, symbol = CURRENCY_SYMBOL): string {
  if (!isFiniteNumber(value)) return EMPTY;
  return withSymbol(value, Math.abs(value).toLocaleString(LOCALE), symbol);
}

export function formatNumber(
  value: number | null | undefined,
  options: { minDecimals?: number; maxDecimals?: number } = {},
): string {
  if (!isFiniteNumber(value)) return EMPTY;
  const { minDecimals = 0, maxDecimals = 3 } = options;
  return value.toLocaleString(LOCALE, {
    minimumFractionDigits: minDecimals,
    maximumFractionDigits: maxDecimals,
  });
}

export function formatQty(value: number | null | undefined, unit?: string): string {
  return unit ? `${formatNumber(value)} ${unit}` : formatNumber(value);
}

/** "1 item" / "3 items" — a count beside a noun has to agree with it. */
export function formatCount(value: number | null | undefined, singular: string, plural = `${singular}s`): string {
  return `${formatNumber(value)} ${value === 1 ? singular : plural}`;
}

export function formatPercent(value: number | null | undefined, maxDecimals = 1): string {
  if (!isFiniteNumber(value)) return EMPTY;
  return `${value.toLocaleString(LOCALE, { maximumFractionDigits: maxDecimals })}%`;
}

/** A ratio such as return on ad spend: 3 means three rupees back per rupee spent. */
export function formatMultiple(value: number | null | undefined, maxDecimals = 1): string {
  if (!isFiniteNumber(value)) return EMPTY;
  return `${value.toLocaleString(LOCALE, { maximumFractionDigits: maxDecimals })}×`;
}

function trimTrailingZero(text: string): string {
  return text.replace(/\.0$/, '');
}

/** Counts for axis labels and chips: 850, 1.2k, 3.4L, 1.1Cr. */
export function formatCompact(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) return EMPTY;
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1e7) return `${sign}${trimTrailingZero((abs / 1e7).toFixed(1))}Cr`;
  if (abs >= 1e5) return `${sign}${trimTrailingZero((abs / 1e5).toFixed(1))}L`;
  if (abs >= 1e3) return `${sign}${trimTrailingZero((abs / 1e3).toFixed(1))}k`;
  return `${sign}${Math.round(abs)}`;
}

/** Money for axis labels and chips, where two decimals would be noise. */
export function formatMoneyCompact(value: number | null | undefined, symbol = CURRENCY_SYMBOL): string {
  const text = formatCompact(value);
  if (text === EMPTY) return EMPTY;
  return text.startsWith('-') ? `-${symbol}${text.slice(1)}` : `${symbol}${text}`;
}

/** Latitude or longitude to four decimals, as the field app records it. */
export function formatCoordinate(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) return EMPTY;
  return value.toFixed(4);
}

export function formatDate(
  value: string | number | Date | null | undefined,
  style: DateStyle = 'numeric',
): string {
  const date = toDate(value);
  if (!date) return EMPTY;
  const options = DATE_OPTIONS[style];
  return options.hour || options.minute
    ? date.toLocaleString(LOCALE, options)
    : date.toLocaleDateString(LOCALE, options);
}

export function formatDateTime(value: string | number | Date | null | undefined): string {
  return formatDate(value, 'dateTime');
}

export function formatTime(value: string | number | Date | null | undefined): string {
  return formatDate(value, 'time');
}
