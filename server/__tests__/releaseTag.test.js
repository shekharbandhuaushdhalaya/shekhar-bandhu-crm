const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { assess, parseEntries, parseTags, release } = require('../../scripts/release-tag.cjs');

const CHANGELOG = [
  '## 2026-12-10 — Erasure requests wait for a second person',
  '',
  '- something',
  '',
  '## 2026-12-09 — Phase 4: sales return discovery',
  '',
  '- something else',
].join('\n');

// git refuses to write a commit or a tag without a name and an email. The runner that executes
// this suite has no `~/.gitconfig`, so the identity is passed in rather than inherited: the
// script spawns its own git, and the release below hands it these same four variables.
const IDENTITY = {
  GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.test',
};

function git(cwd, args, env = {}) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      ...IDENTITY,
      ...env,
    },
  });
}

describe('release tags', () => {
  test('a changelog entry is its date and its heading', () => {
    const entries = parseEntries(CHANGELOG);
    expect(entries).toEqual([
      { date: '2026-12-10', title: 'Erasure requests wait for a second person', heading: '2026-12-10 — Erasure requests wait for a second person' },
      { date: '2026-12-09', title: 'Phase 4: sales return discovery', heading: '2026-12-09 — Phase 4: sales return discovery' },
    ]);
  });

  test('versions sort numerically, not lexically', () => {
    const tags = parseTags(['v1.9.0\t2026-01-01T00:00:00Z\ta', 'v1.10.0\t2026-01-02T00:00:00Z\tb', 'pre-stack-merge\t2026-01-03T00:00:00Z\tc'].join('\n'));
    expect(tags.map((tag) => tag.name)).toEqual(['v1.10.0', 'v1.9.0']);
  });

  test('the newest tag must quote the newest changelog heading', () => {
    const entries = parseEntries(CHANGELOG);
    const ok = assess({ entries, tags: [{ name: 'v2.0.0', version: [2, 0, 0], subject: entries[0].heading }] });
    expect(ok.ok).toBe(true);

    const stale = assess({ entries, tags: [{ name: 'v1.0.0', version: [1, 0, 0], subject: entries[1].heading }] });
    expect(stale.ok).toBe(false);
    expect(stale.reason).toContain('v1.0.0');
    expect(stale.reason).toContain(entries[0].heading);
  });

  test('no tags at all is a failure with the command that fixes it', () => {
    const verdict = assess({ entries: parseEntries(CHANGELOG), tags: [] });
    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toContain('npm run release --');
  });

  test('an empty changelog is a failure, not a vacuous pass', () => {
    expect(assess({ entries: [], tags: [] }).ok).toBe(false);
  });

  test('release tags the head commit with the newest heading', () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'release-tag-'));
    git(cwd, ['init', '-q', '-b', 'main']);
    fs.writeFileSync(path.join(cwd, 'file.txt'), 'one\n');
    git(cwd, ['add', '.']);
    git(cwd, ['commit', '-q', '-m', 'first']);

    const { name, heading } = release('1.0.0', { cwd, changelog: CHANGELOG, env: IDENTITY });
    expect(name).toBe('v1.0.0');
    expect(heading).toBe('2026-12-10 — Erasure requests wait for a second person');
    expect(git(cwd, ['tag', '--list', 'v1.0.0']).trim()).toBe('v1.0.0');
    expect(git(cwd, ['for-each-ref', '--format=%(contents:subject)', 'refs/tags/v1.0.0']).trim()).toBe(heading);
  });

  test('release refuses a version that is not three numbers', () => {
    expect(() => release('1.0', { changelog: CHANGELOG, cwd: os.tmpdir() })).toThrow(/1\.2\.0/);
  });
});
