#!/usr/bin/env node
/**
 * Measures how much a pull request changes, so a 300-file branch cannot arrive as one PR.
 *
 * The number is lines added plus lines removed, from `git diff --numstat`, which is what a
 * reviewer actually has to read. Two kinds of change are counted separately rather than
 * against the cap: a deleted file (nothing to review) and a move into docs/archive/
 * (the same prose, retired). Everything else counts.
 *
 *   node scripts/check-pr-size.js                    measure origin/main...HEAD
 *   node scripts/check-pr-size.js --base <ref> --head <ref>
 *   node scripts/check-pr-size.js --check            exit 1 when over the cap (local use)
 *   node scripts/check-pr-size.js --json             machine-readable, for CI
 *
 * The default is to warn and exit 0: the cap is a review convention, not a correctness
 * gate, and a PR that is over it must still be allowed to run its tests. `--check` is for
 * a person who wants the failure locally.
 */
const { execFileSync } = require('child_process');

const LIMIT = 1500;
const SEPARATE = [
  { name: 'deleted', test: (row) => row.deleted },
  { name: 'archived', test: (row) => row.path.startsWith('docs/archive/') },
];

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

function parseArgs(argv) {
  const options = { base: 'origin/main', head: 'HEAD', check: false, json: false, limit: LIMIT };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--check') options.check = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--base') options.base = argv[++i];
    else if (arg === '--head') options.head = argv[++i];
    else if (arg === '--limit') options.limit = Number(argv[++i]);
    else throw new Error(`unknown argument ${arg}`);
  }
  return options;
}

function rowsFor({ base, head }) {
  // Three dots: measure what the branch adds, not what main moved on without it.
  const range = `${base}...${head}`;
  const numstat = git(['diff', '--numstat', '--no-renames', range]).trim();
  const deleted = new Set(
    git(['diff', '--name-only', '--diff-filter=D', range]).trim().split('\n').filter(Boolean)
  );
  if (!numstat) return [];
  return numstat.split('\n').map((line) => {
    const [added, removed, path] = line.split('\t');
    return {
      path,
      added: added === '-' ? 0 : Number(added),
      removed: removed === '-' ? 0 : Number(removed),
      deleted: deleted.has(path),
    };
  });
}

function summarize(rows) {
  const groups = new Map(SEPARATE.map((group) => [group.name, 0]));
  const counted = [];
  for (const row of rows) {
    const group = SEPARATE.find((candidate) => candidate.test(row));
    const lines = row.added + row.removed;
    if (group) groups.set(group.name, groups.get(group.name) + lines);
    else counted.push({ ...row, lines });
  }
  const total = counted.reduce((sum, row) => sum + row.lines, 0);
  return {
    total,
    files: counted.length,
    separate: Object.fromEntries(groups),
    largest: counted.sort((a, b) => b.lines - a.lines).slice(0, 10),
  };
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const rows = rowsFor(options);
  const summary = summarize(rows);
  const over = summary.total > options.limit;

  if (options.json) {
    process.stdout.write(`${JSON.stringify({ ...summary, limit: options.limit, over }, null, 2)}\n`);
  } else {
    const width = summary.largest.reduce((max, row) => Math.max(max, row.path.length), 0);
    console.log(`Changed lines against ${options.base}: ${summary.total} in ${summary.files} files (cap ${options.limit})`);
    for (const row of summary.largest) {
      console.log(`  ${row.path.padEnd(width)}  ${String(row.lines).padStart(6)}  +${row.added}/-${row.removed}`);
    }
    for (const [name, lines] of Object.entries(summary.separate)) {
      if (lines > 0) console.log(`  counted separately: ${name} ${lines} lines`);
    }
    console.log(over
      ? `OVER CAP by ${summary.total - options.limit} lines. Split the PR, or say in the body why it cannot be.`
      : `Within the cap by ${options.limit - summary.total} lines.`);
    if (over) console.log('::warning::This pull request changes ' + summary.total + ' lines, over the ' + options.limit + ' line review cap. See docs/BRANCH_SPLIT_MAP.md.');
  }

  if (options.check && over) process.exit(1);
}

main();
