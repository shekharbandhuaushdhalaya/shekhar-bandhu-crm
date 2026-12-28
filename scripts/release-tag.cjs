#!/usr/bin/env node
/**
 * A release is a tag whose message is the newest heading in CHANGELOG.md.
 *
 *   npm run release -- 1.1.0        tag the head commit v1.1.0 with that heading
 *   node scripts/release-tag.cjs --check
 *
 * `--check` fails while the changelog has an entry no tag closes, which is the only way a
 * "tag discipline" sentence can be more than a sentence. It runs on `main` rather than on a pull
 * request: a release that has not been cut yet must not block the work that goes into it.
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CHANGELOG = path.join(ROOT, 'CHANGELOG.md');
const HEADING = /^## (\d{4}-\d{2}-\d{2}) — (.+)$/;
const SEMVER = /^v(\d+)\.(\d+)\.(\d+)$/;

function git(args, cwd = ROOT, env = {}) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...env } });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${(result.stderr || '').trim()}`);
  return result.stdout.trim();
}

function parseEntries(markdown) {
  const entries = [];
  for (const line of markdown.split('\n')) {
    const match = HEADING.exec(line);
    if (match) entries.push({ date: match[1], title: match[2].trim(), heading: `${match[1]} — ${match[2].trim()}` });
  }
  return entries;
}

function parseTags(raw) {
  const tags = [];
  for (const line of raw.split('\n')) {
    const [name, createdAt, subject = ''] = line.split('\t');
    const match = name && SEMVER.exec(name);
    if (!match) continue;
    tags.push({ name, version: match.slice(1).map(Number), createdAt, subject: subject.trim() });
  }
  return tags.sort((a, b) => {
    for (let i = 0; i < 3; i += 1) if (a.version[i] !== b.version[i]) return b.version[i] - a.version[i];
    return 0;
  });
}

function readTags(cwd = ROOT) {
  return parseTags(git(['for-each-ref', '--format=%(refname:short)\t%(creatordate:iso-strict)\t%(contents:subject)', 'refs/tags'], cwd));
}

/** The check is a comparison of two strings a person can look up, not a heuristic. */
function assess({ entries, tags }) {
  if (entries.length === 0) return { ok: false, reason: 'CHANGELOG.md has no `## YYYY-MM-DD — title` entry to release.' };
  const head = entries[0];
  if (tags.length === 0) {
    return { ok: false, reason: `No vX.Y.Z tag exists; the newest changelog entry (${head.heading}) has never been released. Run \`npm run release -- 1.0.0\`.` };
  }
  const newest = tags[0];
  if (newest.subject !== head.heading) {
    return {
      ok: false,
      reason: `Newest tag ${newest.name} is "${newest.subject || '(no message)'}", but the newest changelog entry is "${head.heading}". Run \`npm run release -- <next version>\`.`,
    };
  }
  return { ok: true, reason: `Newest tag ${newest.name} closes the newest changelog entry (${head.heading}).` };
}

function release(version, { cwd = ROOT, changelog = fs.readFileSync(CHANGELOG, 'utf8'), env = {} } = {}) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`release needs a version like 1.2.0, got "${version}"`);
  const [head] = parseEntries(changelog);
  if (!head) throw new Error('CHANGELOG.md has no dated entry to release');
  const name = `v${version}`;
  git(['tag', '-a', name, '-m', head.heading], cwd, env);
  return { name, heading: head.heading };
}

module.exports = { assess, parseEntries, parseTags, release, readTags };

if (require.main === module) {
  const [, , ...argv] = process.argv;
  try {
    if (argv.includes('--check')) {
      const entries = parseEntries(fs.readFileSync(CHANGELOG, 'utf8'));
      const verdict = assess({ entries, tags: readTags() });
      console.log(verdict.ok ? `release-tag: ${verdict.reason}` : `release-tag: ${verdict.reason}`);
      process.exit(verdict.ok ? 0 : 1);
    }
    const version = argv.find((arg) => !arg.startsWith('-'));
    if (!version) throw new Error('usage: node scripts/release-tag.cjs <1.2.0> | --check');
    const { name, heading } = release(version);
    console.log(`release-tag: tagged ${name} with "${heading}". Push it with \`git push origin ${name}\`.`);
  } catch (error) {
    console.error(`release-tag: ${error.message}`);
    process.exit(1);
  }
}
