const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { listBranches, render } = require('../../scripts/list-stale-branches');

const DAY_MS = 86_400_000;

function git(cwd, args, env = {}) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.test',
      GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.test',
      ...env,
    },
  });
}

function commitAt(cwd, message, daysAgo) {
  const when = new Date(Date.now() - daysAgo * DAY_MS).toISOString();
  fs.writeFileSync(path.join(cwd, 'file.txt'), `${message}\n`);
  git(cwd, ['add', '.']);
  git(cwd, ['commit', '-m', message], { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when });
}

describe('the stale branch report', () => {
  let repo;

  beforeAll(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'branch-report-'));
    git(repo, ['init', '-b', 'main']);
    commitAt(repo, 'first', 90);
    git(repo, ['checkout', '-b', 'ws/merged-and-done']);
    commitAt(repo, 'merged work', 40);
    git(repo, ['checkout', 'main']);
    git(repo, ['merge', '--no-ff', '-m', 'merge it', 'ws/merged-and-done']);
    git(repo, ['checkout', '-b', 'ws/abandoned']);
    commitAt(repo, 'left behind', 45);
    git(repo, ['checkout', 'main']);
    git(repo, ['checkout', '-b', 'ws/live']);
    commitAt(repo, 'still going', 1);
    git(repo, ['checkout', 'main']);
  });

  afterAll(() => {
    fs.rmSync(repo, { recursive: true, force: true });
  });

  test('sorts a merged branch into delete, an untouched one into decide, and today’s into active', () => {
    const rows = listBranches({ cwd: repo, days: 30, base: 'main' });
    const verdict = Object.fromEntries(rows.map((row) => [row.name, row.verdict]));

    expect(verdict['ws/merged-and-done']).toBe('delete');
    expect(verdict['ws/abandoned']).toBe('decide');
    expect(verdict['ws/live']).toBe('active');
  });

  test('never proposes deleting the branch it is comparing against', () => {
    const rows = listBranches({ cwd: repo, days: 30, base: 'main' });
    expect(rows.map((row) => row.name)).not.toContain('main');
  });

  test('counts the age of the newest commit, not the age of the branch', () => {
    const rows = listBranches({ cwd: repo, days: 30, base: 'main' });
    const abandoned = rows.find((row) => row.name === 'ws/abandoned');
    expect(abandoned.ageDays).toBeGreaterThanOrEqual(44);
    expect(abandoned.ageDays).toBeLessThanOrEqual(46);
  });

  test('the printed report says which group each branch is in, and that it deletes nothing', () => {
    const rows = listBranches({ cwd: repo, days: 30, base: 'main' });
    const text = render(rows, 30);

    expect(text).toContain('Safe to delete');
    expect(text).toContain('ws/merged-and-done');
    expect(text).toContain('No commit for 30+ days');
    expect(text).toContain('This script never deletes');
  });
});
