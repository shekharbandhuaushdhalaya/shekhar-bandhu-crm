#!/usr/bin/env node
/**
 * Keeps the react-hooks/set-state-in-effect exemption list honest.
 *
 * The list in eslint.config.mjs is a migration queue, so it may shrink but never
 * grow, and an entry that no longer has an effect to exempt must be deleted. Without
 * this check the list would quietly become a permanent allow-list.
 */
const fs = require('fs');
const path = require('path');

const PINNED = 43;
const root = path.join(__dirname, '..');
const configPath = path.join(root, 'eslint.config.mjs');
const source = fs.readFileSync(configPath, 'utf8');

const match = source.match(/const setStateInEffectQueue = \[([\s\S]*?)\n\];/);
if (!match) {
  console.error('check-hooks-queue: setStateInEffectQueue not found in eslint.config.mjs');
  process.exit(1);
}

const entries = [...match[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
const problems = [];

if (entries.length > PINNED) {
  problems.push(
    `the queue grew from ${PINNED} to ${entries.length}. A new file must satisfy ` +
    `react-hooks/set-state-in-effect, not join the queue.`
  );
}
if (entries.length < PINNED) {
  problems.push(
    `the queue fell from ${PINNED} to ${entries.length}. Lower PINNED in ` +
    `scripts/check-hooks-queue.cjs to ${entries.length} so the gain is kept.`
  );
}

const sorted = [...entries].sort();
if (JSON.stringify(sorted) !== JSON.stringify(entries)) {
  problems.push('entries are not sorted; keep the list alphabetical so diffs are readable.');
}
if (new Set(entries).size !== entries.length) {
  problems.push('the list contains a duplicate entry.');
}

for (const entry of entries) {
  // A path may contain glob metacharacters (a route like [id].tsx) that the config
  // has to escape, so undo that before touching the filesystem.
  const file = path.join(root, entry.replace(/\\/g, ''));
  if (!fs.existsSync(file)) {
    problems.push(`${entry} does not exist.`);
    continue;
  }
  if (!/useEffect\s*\(/.test(fs.readFileSync(file, 'utf8'))) {
    problems.push(`${entry} has no useEffect left, so it no longer needs the exemption.`);
  }
}

if (problems.length) {
  console.error('check-hooks-queue: the set-state-in-effect queue is not in order.');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log(`check-hooks-queue: ${entries.length} files queued for react-hooks/set-state-in-effect.`);
