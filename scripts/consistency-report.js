#!/usr/bin/env node
/**
 * Re-measures the consistency programme's drift and writes docs/CONSISTENCY.md.
 *
 * Every row is a count taken from the tree, next to the number the baseline recorded on
 * 2026-12-10. `--check` exits non-zero when the committed report no longer matches the tree, so a
 * fix that is not re-measured fails the build rather than quietly improving a document.
 *
 *   node scripts/consistency-report.js           # print
 *   node scripts/consistency-report.js --write   # write docs/CONSISTENCY.md
 *   node scripts/consistency-report.js --check   # compare, exit 1 when stale
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const REPORT = path.join(ROOT, 'docs', 'CONSISTENCY.md');

const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');
const exists = relative => fs.existsSync(path.join(ROOT, relative));

function walk(dir, filter = file => file.endsWith('.js')) {
  const absolute = path.join(ROOT, dir);
  if (!fs.existsSync(absolute)) return [];
  return fs.readdirSync(absolute, { withFileTypes: true }).flatMap(entry => {
    if (entry.name === 'node_modules' || entry.name === 'dist') return [];
    const relative = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(relative, filter) : (filter(relative) ? [relative] : []);
  });
}

const count = (files, pattern) =>
  files.reduce((total, file) => total + (read(file).match(pattern) || []).length, 0);

const filesMatching = (files, pattern) => files.filter(file => pattern.test(read(file)));

// Each measure returns the number the tree holds today. `baseline` is what docs/CONSISTENCY_BASELINE.md
// recorded before the programme started; `better` says which direction is an improvement.
const MEASURES = [
  {
    id: 'M9a',
    title: 'Client GST state codes',
    baseline: 37,
    better: 'higher',
    note: 'the generated list, against the server’s 40',
    measure: () => {
      const client = read('admin-crm/constants/indianStates.ts').match(/^\s*"\d{2}":\s*"/gm) || [];
      return client.length;
    },
  },
  {
    id: 'M9b',
    debt: true,
    title: 'Client copies of the state list',
    baseline: 2,
    better: 'lower',
    note: 'files that define a state map other than the generated one',
    measure: () => filesMatching(
      walk('admin-crm', f => /\.(ts|tsx)$/.test(f) && !/tests|constants\/indianStates/.test(f)),
      /STATE_NAMES|GST_STATE_CODES\s*[:=]\s*\{/
    ).length,
  },
  {
    id: 'M4',
    debt: true,
    title: 'Hard-coded home state in the client',
    baseline: 9,
    better: 'lower',
    note: "the quoted literal outside its one definition, the generated list and the tests",
    measure: () => count(
      walk('admin-crm', f => /\.(ts|tsx|cjs)$/.test(f) && !/tests|constants\/indianStates|utils\/invoiceMath/.test(f)),
      /['"]Uttar Pradesh['"]/g
    ),
  },
  {
    id: 'M6',
    title: 'escapeRegex definitions in the server',
    baseline: 9,
    better: 'lower',
    note: 'the shared helper plus every local copy',
    measure: () => count(
      walk('server', f => f.endsWith('.js') && !f.includes('__tests__')),
      /(?:function escapeRegex\s*\(|const escapeRegex\s*=)/g
    ),
  },
  {
    id: 'M5',
    debt: true,
    title: 'Reference counts that answer zero when the read fails',
    baseline: 2,
    better: 'lower',
    note: 'catch blocks in the party delete guard that return 0',
    measure: () => count([path.join('server', 'utils', 'partyReferenceCounts.js')], /catch\s*\{\s*return 0;?\s*\}/g),
  },
  {
    id: 'M5b',
    title: 'Raw sub-pipelines in application code',
    baseline: 7,
    better: 'lower',
    note: '$lookup, $unionWith and .collection( in the four files the baseline named',
    measure: () => count(
      [
        path.join('server', 'routes', 'analytics', 'analytics.js'),
        path.join('server', 'services', 'partyLedgerPipeline.js'),
        path.join('server', 'utils', 'inventoryReconciliation.js'),
        path.join('server', 'utils', 'partyReferenceCounts.js'),
      ],
      /\$lookup\s*:|\$unionWith\s*:|\.collection\(/g
    ),
  },
  {
    id: 'M9c',
    debt: true,
    title: 'Client money formatters that round before formatting',
    baseline: 3,
    better: 'lower',
    note: 'formatMoneyAuto(Math.round(...)) on the ageing page',
    measure: () => count([path.join('admin-crm', 'app', 'ageing', 'index.tsx')], /formatMoneyAuto\(\s*Math\.round/g),
  },
  {
    id: 'M8',
    title: 'Routes that read from, to and search through one reader',
    baseline: 0,
    better: 'higher',
    note: 'route files importing readSearch',
    measure: () => filesMatching(walk('server/routes'), /readSearch/).length,
  },
  {
    id: 'M11',
    title: 'Declared Node major against the image major',
    baseline: 0,
    better: 'lower',
    note: 'a non-zero number means package.json and the Dockerfile disagree',
    measure: () => {
      const declared = Number(JSON.parse(read('server/package.json')).engines.node.match(/>=\s*(\d+)/)[1]);
      const image = Number(read('server/Dockerfile').match(/^FROM node:(\d+)/m)[1]);
      return Math.abs(declared - image);
    },
  },
];

function apiDebt() {
  const file = path.join('server', '__tests__', 'apiConventionsBaseline.json');
  if (!exists(file)) return null;
  const baseline = JSON.parse(read(file));
  // deviations is { action: { verb: routeCount } }. A route that already uses the proposed verb is
  // not a deviation, so the count is the routes on any other verb.
  const proposed = baseline.proposedVerbs || {};
  const verbs = Object.entries(baseline.deviations || {}).reduce(
    (total, [action, byVerb]) => total + Object.entries(byVerb)
      .filter(([verb]) => verb !== proposed[action])
      .reduce((sum, [, routes]) => sum + routes, 0),
    0
  );
  const envelopes = baseline.bareEnvelopes || [];
  const words = baseline.statusVocabulary || [];
  const size = value => (Array.isArray(value) ? value.length : Object.keys(value || {}).length);
  return { verbs, envelopes: size(envelopes), words: size(words) };
}

function buildReport() {
  const rows = MEASURES.map(measure => {
    const value = measure.measure();
    const direction = value === measure.baseline ? 'unchanged' : (value > measure.baseline ? 'up' : 'down');
    const improved = value === measure.baseline
      ? 'unchanged'
      : ((measure.better === 'lower') === (value < measure.baseline) ? 'improved' : 'regressed');
    return { ...measure, value, direction, improved };
  });
  const debt = apiDebt();

  const lines = [
    '# Consistency',
    '',
    'Generated by `node scripts/consistency-report.js --write`. Do not edit by hand: the numbers come',
    'from the tree, and `server/__tests__/consistencyReport.test.js` fails when this page and the tree',
    'disagree. The measurement before the programme started is in `docs/CONSISTENCY_BASELINE.md`.',
    '',
    '| | Measure | Baseline | Now | Change | How |',
    '|---|---|---|---|---|---|',
    ...rows.map(row => `| ${row.id} | ${row.title} | ${row.baseline} | **${row.value}** | ${row.improved} | ${row.note} |`),
  ];

  if (debt) {
    lines.push(
      '',
      '## API convention debt',
      '',
      'Ratchets from `server/__tests__/apiConventionsBaseline.json`, held by `apiConventions.test.js`.',
      'They move only when someone edits the baseline on purpose.',
      '',
      '| Rule | Recorded |',
      '|---|---|',
      `| Routes off the proposed verb | ${debt.verbs} |`,
      `| Bare list responses | ${debt.envelopes} |`,
      `| Status words across enumerations | ${debt.words} |`,
      '',
      '`docs/API_CONVENTIONS.md` states 7 for the first row and the baseline records 8: every recorded',
      'deviation is on a verb other than the proposed one, so 8 is what the scanner enforces. The prose',
      'is one short of the ratchet.'
    );
  }

  const unresolved = rows.filter(row => row.debt && row.value !== 0);
  lines.push(
    '',
    '## What is left',
    '',
    unresolved.length
      ? [
        'These counts are not zero, and each one is either a decision waiting for the owner or work',
        'that has not been scheduled:',
        '',
        ...unresolved.map(row => `- **${row.id} ${row.title}** — ${row.value} (baseline ${row.baseline}). ${row.note}.`),
      ].join('\n')
      : 'Nothing measured here is still above zero.',
    '',
    'The programme’s open decisions are recorded in `docs/PROGRAMME_LOG.md` under H.'
  );

  return lines.join('\n') + '\n';
}

const args = process.argv.slice(2);
const report = buildReport();

if (args.includes('--write')) {
  fs.writeFileSync(REPORT, report);
  console.log(`wrote ${path.relative(ROOT, REPORT)}`);
} else if (args.includes('--check')) {
  const committed = fs.existsSync(REPORT) ? fs.readFileSync(REPORT, 'utf8') : '';
  if (committed !== report) {
    console.error('docs/CONSISTENCY.md is stale. Run: node scripts/consistency-report.js --write');
    process.exit(1);
  }
  console.log('docs/CONSISTENCY.md is current.');
} else {
  process.stdout.write(report);
}

module.exports = { buildReport, MEASURES };
