const assert = require('node:assert/strict');
const test = require('node:test');

const { paintRanges, summarise, verdict } = require('../scripts/test-coverage.cjs');

// Spelled in two pieces on purpose: scripts/test-frontend.cjs derives the modules to compile from
// every `.test-dist/<path>.js` string in a test file, and these fixtures name files that do not exist.
const DIST = `${'.test'}-${'dist'}`;
const distPath = (file) => `/repo/admin-crm/${DIST}/${file}`;

function report(url, ranges) {
  return { result: [{ url, functions: ranges.map(({ start, end, count }) => ({ ranges: [{ startOffset: start, endOffset: end, count }] })) }] };
}

test('nested ranges: the narrowest range wins, so a skipped branch reads as uncovered', () => {
  // Whole function covered (0..100), the inner else-branch never ran (40..60).
  const paint = paintRanges([
    { start: 0, end: 100, count: 1 },
    { start: 40, end: 60, count: 0 },
  ], 100);
  assert.equal(paint.filter((value) => value === 1).length, 80);
  assert.equal(paint.filter((value) => value === 0).length, 20);
});

test('only modules compiled into .test-dist are counted', () => {
  const files = summarise([
    report(distPath('features/money.js'), [{ start: 0, end: 10, count: 1 }]),
    report('file:///repo/admin-crm/utils/api.js', [{ start: 0, end: 10, count: 1 }]),
    report('file:///repo/admin-crm/scripts/test-frontend.cjs', [{ start: 0, end: 10, count: 1 }]),
  ]);
  assert.deepEqual(files.map((entry) => entry.file), ['features/money.js']);
});

test('a module loaded twice is summed once per byte, not counted twice', () => {
  const files = summarise([
    report(distPath('features/money.js'), [{ start: 0, end: 10, count: 1 }]),
    report(distPath('features/money.js'), [{ start: 0, end: 10, count: 1 }]),
  ]);
  assert.equal(files[0].total, 20);
  assert.equal(files[0].percent, 100);
});

test('a tier under its floor fails, and the failure names the tier', () => {
  const files = [
    { file: 'features/a.js', covered: 50, total: 100, percent: 50 },
    { file: 'utils/b.js', covered: 100, total: 100, percent: 100 },
  ];
  const result = verdict({
    files,
    tiers: [
      { name: 'features', matcher: /^features\//, floor: 90 },
      { name: 'utils', matcher: /^utils\//, floor: 60 },
    ],
  });
  assert.equal(result.ok, false);
  assert.deepEqual(result.rows.map((row) => row.ok), [false, true]);
});

test('a tier with no matching files fails instead of passing vacuously', () => {
  const result = verdict({
    files: [{ file: 'features/a.js', covered: 10, total: 10, percent: 100 }],
    tiers: [{ name: 'components', matcher: /^components\//, floor: 0 }],
  });
  assert.equal(result.ok, false);
  assert.equal(result.rows[0].files, 0);
});

test('a green report says so', () => {
  const result = verdict({
    files: [{ file: 'features/a.js', covered: 95, total: 100, percent: 95 }],
    tiers: [{ name: 'features', matcher: /^features\//, floor: 93 }],
  });
  assert.equal(result.ok, true);
});
