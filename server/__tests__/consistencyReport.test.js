const fs = require('node:fs');
const path = require('node:path');
const { buildReport } = require('../../scripts/consistency-report');

/**
 * The report is a measurement, so it can only be trusted while it equals what the script measures.
 * This is the same ratchet docs/PERFORMANCE_QUERY_INVENTORY.md uses: edit the tree without
 * re-measuring and the suite says so.
 */
describe('the consistency report', () => {
  test('docs/CONSISTENCY.md equals what the tree measures', () => {
    const committed = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'CONSISTENCY.md'), 'utf8');
    expect(committed).toBe(buildReport());
  });

  test('every measure reports a number, not a guess', () => {
    const report = buildReport();
    const rows = report.split('\n').filter(line => /^\| M\d/.test(line));
    expect(rows.length).toBeGreaterThanOrEqual(9);
    for (const row of rows) {
      expect(row).toMatch(/\| \*\*\d+\*\* \| (improved|regressed|unchanged) \|/);
    }
  });

  test('the report names the decisions rather than repeating them', () => {
    // A report that restates a decision drifts from it; one that points at it does not.
    expect(buildReport()).toContain('docs/PROGRAMME_LOG.md');
    expect(buildReport()).toContain('docs/CONSISTENCY_BASELINE.md');
  });
});
