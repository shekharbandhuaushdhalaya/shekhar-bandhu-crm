const fs = require('node:fs');
const { scan, PATTERNS, BASELINE } = require('../../scripts/scan-query-input');
const { readPagination, readStrictPagination, readInt, readEnum, readBoolean } = require('../utils/queryInput');

/**
 * The query string is read by hand in most route files, and every hand-written copy decided its own
 * bounds. `server/utils/queryInput.js` is the one reader; this file records how many places have not
 * moved onto it yet, and fails when the number grows.
 *
 * The ratchet is per file. A total would let one file gain a parse while another loses one, which is
 * exactly the drift being counted.
 *
 *   node scripts/scan-query-input.js --write    # re-record after converting files
 */
const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));

describe('query input has one reader', () => {
  test('no route parses more of the query than the baseline records', () => {
    const current = scan();
    const grown = [];
    for (const [file, counts] of Object.entries(current)) {
      const recorded = baseline.files[file];
      if (!recorded) {
        grown.push(`${file}: not recorded (${JSON.stringify(counts)})`);
        continue;
      }
      for (const key of Object.keys(PATTERNS)) {
        if ((counts[key] || 0) > (recorded[key] || 0)) {
          grown.push(`${file}: ${key} ${recorded[key] || 0} -> ${counts[key]}`);
        }
      }
    }
    expect(grown).toEqual([]);
  });

  test('the listings this task converted read no page or limit by hand', () => {
    const current = scan();
    // Files where every listing now goes through readPagination or readStrictPagination.
    const zeroed = [
      'server/routes/manufacturing/qualityAudits.js',
      'server/routes/operations/dispatches.js',
      'server/routes/marketing/campaigns.js',
      'server/routes/sales/salesReturns.js',
      'server/routes/portal/portal.js',
    ];
    const remaining = zeroed
      .filter(file => current[file]?.pageLimit)
      .map(file => `${file}: pageLimit=${current[file].pageLimit}`);
    expect(remaining).toEqual([]);
  });

  test('two endpoints keep their own validation because their message is the contract', () => {
    // inventory-entries' movement list caps at 50 with "limit must be a positive integer";
    // quarantine's MR-sample list refuses a non-whole page with "page and limit must be positive
    // whole numbers". Both are stricter than readStrictPagination and say something different, so
    // converting them would change an error a client can read. They stay, and the ratchet holds
    // them where they are.
    const current = scan();
    expect(current['server/routes/inventory/inventory-entries.js'].pageLimit).toBe(2);
    expect(current['server/routes/manufacturing/quarantine.js'].pageLimit).toBe(2);
  });

  test('the recorded debt only shrinks', () => {
    const current = scan();
    const recordedTotal = Object.values(baseline.files)
      .reduce((sum, counts) => sum + Object.values(counts).reduce((a, b) => a + b, 0), 0);
    const currentTotal = Object.values(current)
      .reduce((sum, counts) => sum + Object.values(counts).reduce((a, b) => a + b, 0), 0);
    expect(currentTotal).toBeLessThanOrEqual(recordedTotal);
    // Re-record with `node scripts/scan-query-input.js --write` when this is true and the drop is
    // deliberate; otherwise the baseline is describing a tree that no longer exists.
    expect(recordedTotal - currentTotal).toBeGreaterThanOrEqual(0);
  });
});

describe('the reader behaves the way the copies did', () => {
  test('pagination clamps, which is what most listings did', () => {
    expect(readPagination({})).toMatchObject({ page: 1, limit: 50, skip: 0, paginated: false });
    expect(readPagination({ page: '-3', limit: '1000' })).toMatchObject({ page: 1, limit: 100 });
    expect(readPagination({ page: '4', limit: '10' })).toMatchObject({ page: 4, limit: 10, skip: 30, paginated: true });
    expect(readPagination({}, { defaultLimit: 24 })).toMatchObject({ limit: 24 });
  });

  test('strict pagination refuses what clamping would have served', () => {
    expect(readStrictPagination({}).error).toBeNull();
    expect(readStrictPagination({ page: '2', limit: '100' })).toMatchObject({ page: 2, limit: 100, skip: 100 });
    for (const query of [{ page: '-3' }, { limit: '0' }, { limit: '101' }, { page: '2.5' }, { page: 'abc' }]) {
      expect(readStrictPagination(query).error).toBe('Pagination must use a positive page and a limit from 1 to 100');
    }
  });

  test('a bounded integer falls back rather than throwing', () => {
    expect(readInt({ days: '7' }, ['days'], { fallback: 30, min: 1 })).toBe(7);
    expect(readInt({}, ['days'], { fallback: 30, min: 1 })).toBe(30);
    expect(readInt({ days: '-7' }, ['days'], { fallback: 30, min: 1 })).toBe(1);
    expect(readInt({ days: 'forever' }, ['days'], { fallback: 30, min: 1 })).toBe(30);
  });

  test('an enum and a boolean answer only from the values they were given', () => {
    expect(readEnum({ status: 'open' }, ['status'], ['open', 'closed'])).toBe('open');
    expect(readEnum({ status: 'OPEN' }, ['status'], ['open', 'closed'])).toBeNull();
    expect(readBoolean({ active: 'yes' }, ['active'])).toBe(true);
    expect(readBoolean({ active: '0' }, ['active'])).toBe(false);
    expect(readBoolean({ active: 'perhaps' }, ['active'])).toBeUndefined();
    expect(readBoolean({}, ['active'])).toBeUndefined();
  });
});
