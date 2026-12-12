const { execFileSync } = require('child_process');
const path = require('path');
const {
  startOfDayIST,
  endOfDayIST,
  istDateKey,
  financialYearIST,
  financialYearBoundsIST,
  daysBetweenIST,
} = require('../utils/istDate');

// 2026-03-31T19:00:00Z is 2026-04-01 00:30 IST: the first day of the new financial year.
const APRIL_1_IST = new Date('2026-03-31T19:00:00Z');
// 2026-03-31T18:29:59Z is 2026-03-31 23:59:59 IST: the last second of the old one.
const MARCH_31_IST = new Date('2026-03-31T18:29:59Z');

describe('IST business dates', () => {
  test('a document created just after IST midnight belongs to the new day and year', () => {
    expect(istDateKey(APRIL_1_IST)).toBe('2026-04-01');
    expect(financialYearIST(APRIL_1_IST)).toBe('2026-27');
  });

  test('one second earlier still belongs to the old day and year', () => {
    expect(istDateKey(MARCH_31_IST)).toBe('2026-03-31');
    expect(financialYearIST(MARCH_31_IST)).toBe('2025-26');
  });

  test('the financial year label rolls over on April 1, not January 1', () => {
    expect(financialYearIST(new Date('2026-01-15T06:00:00Z'))).toBe('2025-26');
    expect(financialYearIST(new Date('2026-04-01T06:00:00Z'))).toBe('2026-27');
    expect(financialYearIST(new Date('2026-12-31T06:00:00Z'))).toBe('2026-27');
  });

  test('day boundaries are IST midnight expressed as UTC instants', () => {
    expect(startOfDayIST(APRIL_1_IST).toISOString()).toBe('2026-03-31T18:30:00.000Z');
    expect(endOfDayIST(APRIL_1_IST).toISOString()).toBe('2026-04-01T18:29:59.999Z');
  });

  test('financial year bounds span April 1 to March 31 in IST', () => {
    const { start, end } = financialYearBoundsIST(new Date('2026-08-15T06:00:00Z'));
    expect(start.toISOString()).toBe('2026-03-31T18:30:00.000Z');
    expect(end.toISOString()).toBe('2027-03-31T18:29:59.999Z');
  });

  test('ageing counts whole IST days, not elapsed hours', () => {
    // 23:00 IST on the 1st to 01:00 IST on the 3rd is two calendar days apart.
    expect(daysBetweenIST(new Date('2026-05-01T17:30:00Z'), new Date('2026-05-02T19:30:00Z'))).toBe(2);
    expect(daysBetweenIST(new Date('2026-05-02T19:30:00Z'), new Date('2026-05-01T17:30:00Z'))).toBe(-2);
  });

  test('the result is identical whatever timezone the process runs in', () => {
    const script = `
      const d = require(${JSON.stringify(path.resolve(__dirname, '../utils/istDate.js'))});
      const at = new Date('2026-03-31T19:00:00Z');
      process.stdout.write(JSON.stringify([d.istDateKey(at), d.financialYearIST(at), d.startOfDayIST(at).toISOString()]));
    `;
    const run = tz => execFileSync(process.execPath, ['-e', script], { env: { ...process.env, TZ: tz }, encoding: 'utf8' });

    const results = ['UTC', 'Asia/Kolkata', 'America/New_York', 'Pacific/Kiritimati'].map(run);
    expect(new Set(results).size).toBe(1);
    expect(JSON.parse(results[0])).toEqual(['2026-04-01', '2026-27', '2026-03-31T18:30:00.000Z']);
  });
});
