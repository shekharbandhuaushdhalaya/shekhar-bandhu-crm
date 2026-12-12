/**
 * Business dates are Indian dates. Asia/Kolkata has no daylight saving, so a
 * fixed offset is exact; deriving them from the host's local timezone is not,
 * because the production host runs in UTC and a document created at 02:00 IST
 * would land on the previous day and, at a month boundary, in the previous
 * financial year.
 *
 * Every helper here is pure and reads only UTC getters, so the result does not
 * depend on process.env.TZ.
 */
const IST_OFFSET_MS = 330 * 60 * 1000; // +05:30
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function asDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new TypeError('Invalid date');
  return date;
}

function shiftedParts(value) {
  const shifted = new Date(asDate(value).getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
  };
}

const pad = value => String(value).padStart(2, '0');

/** UTC instant of the first millisecond of the IST day containing `value`. */
function startOfDayIST(value) {
  const { year, month, day } = shiftedParts(value);
  return new Date(Date.UTC(year, month, day) - IST_OFFSET_MS);
}

/** UTC instant of the last millisecond of the IST day containing `value`. */
function endOfDayIST(value) {
  return new Date(startOfDayIST(value).getTime() + MS_PER_DAY - 1);
}

/** `YYYY-MM-DD` for the IST calendar day, for display and grouping. */
function istDateKey(value) {
  const { year, month, day } = shiftedParts(value);
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

/** Indian financial year label, April 1 to March 31, e.g. `2026-27`. */
function financialYearIST(value) {
  const { year, month } = shiftedParts(value);
  const startYear = month >= 3 ? year : year - 1;
  return `${startYear}-${String(startYear + 1).slice(-2)}`;
}

/** UTC instants of the first and last millisecond of the IST financial year. */
function financialYearBoundsIST(value) {
  const { year, month } = shiftedParts(value);
  const startYear = month >= 3 ? year : year - 1;
  return {
    start: new Date(Date.UTC(startYear, 3, 1) - IST_OFFSET_MS),
    end: new Date(Date.UTC(startYear + 1, 2, 31, 23, 59, 59, 999) - IST_OFFSET_MS),
  };
}

/** Whole IST days from `from` to `to`; negative when `to` is earlier. */
function daysBetweenIST(from, to) {
  return Math.round((startOfDayIST(to).getTime() - startOfDayIST(from).getTime()) / MS_PER_DAY);
}

module.exports = {
  IST_OFFSET_MS,
  startOfDayIST,
  endOfDayIST,
  istDateKey,
  financialYearIST,
  financialYearBoundsIST,
  daysBetweenIST,
};
