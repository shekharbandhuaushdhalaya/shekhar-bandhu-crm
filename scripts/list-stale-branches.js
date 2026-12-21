#!/usr/bin/env node
// Lists branches by what can safely be done with them: merged into the default
// branch (delete), no commit for N days (decide), or still moving (leave alone).
// It reads git and prints; it never deletes, because a script that deletes
// branches will eventually delete one somebody was still using.
//
//   node scripts/list-stale-branches.js                # 30-day threshold
//   node scripts/list-stale-branches.js --days 14
//   node scripts/list-stale-branches.js --json
const { spawnSync } = require('node:child_process');

const DAY_MS = 86_400_000;

function git(args, cwd) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${(result.stderr || '').trim()}`);
  }
  return result.stdout;
}

function parseArgs(argv) {
  const args = { days: 30, json: false, base: 'origin/main' };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--json') args.json = true;
    else if (argv[i] === '--days') args.days = Number(argv[++i]);
    else if (argv[i] === '--base') args.base = argv[++i];
  }
  if (!Number.isFinite(args.days) || args.days <= 0) throw new Error('--days needs a positive number');
  return args;
}

function listBranches({ cwd = process.cwd(), days = 30, base = 'origin/main', now = Date.now() } = {}) {
  const raw = git(['for-each-ref', '--format=%(refname:short)%09%(committerdate:iso-strict)%09%(subject)', 'refs/heads', 'refs/remotes'], cwd);
  let mergedInto = new Set();
  try {
    const merged = git(['branch', '--format=%(refname:short)', '--merged', base], cwd);
    mergedInto = new Set(merged.split('\n').map((line) => line.trim()).filter(Boolean));
  } catch {
    // No base ref (a fresh clone with one branch): nothing can be merged yet.
  }

  const baseShort = base.split('/').pop();
  const protectedNames = new Set([baseShort, 'main', 'master', 'HEAD']);
  const rows = [];
  for (const line of raw.split('\n')) {
    const [name, date, subject = ''] = line.split('\t');
    if (!name || name.endsWith('/HEAD') || protectedNames.has(name) || protectedNames.has(name.split('/').pop())) continue;
    const committedAt = new Date(date);
    if (Number.isNaN(committedAt.getTime())) continue;
    const ageDays = Math.floor((now - committedAt.getTime()) / DAY_MS);
    const merged = mergedInto.has(name);
    rows.push({
      name,
      lastCommitAt: committedAt.toISOString(),
      ageDays,
      merged,
      subject: subject.slice(0, 70),
      verdict: merged ? 'delete' : ageDays >= days ? 'decide' : 'active',
    });
  }
  return rows.sort((a, b) => a.verdict.localeCompare(b.verdict) || b.ageDays - a.ageDays);
}

function render(rows, days) {
  const counts = rows.reduce((acc, row) => ({ ...acc, [row.verdict]: (acc[row.verdict] || 0) + 1 }), {});
  const lines = [
    `${rows.length} branches: ${counts.delete || 0} merged, ${counts.decide || 0} untouched for ${days}+ days, ${counts.active || 0} active.`,
    '',
  ];
  for (const verdict of ['delete', 'decide', 'active']) {
    const group = rows.filter((row) => row.verdict === verdict);
    if (!group.length) continue;
    lines.push(verdict === 'delete' ? 'Safe to delete (already in the base branch):' : verdict === 'decide' ? `No commit for ${days}+ days — keep or delete, but say which:` : 'Still moving:');
    for (const row of group) lines.push(`  ${row.name}  ${String(row.ageDays).padStart(3)}d  ${row.subject}`);
    lines.push('');
  }
  lines.push('This script never deletes. Delete with: git branch -d <name> (local) and');
  lines.push('git push <remote> --delete <name> (remote), after checking the name is not');
  lines.push('the base of an open pull request.');
  return lines.join('\n');
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  const rows = listBranches({ days: args.days, base: args.base });
  process.stdout.write(args.json ? `${JSON.stringify(rows, null, 2)}\n` : `${render(rows, args.days)}\n`);
}

module.exports = { listBranches, render, parseArgs };
