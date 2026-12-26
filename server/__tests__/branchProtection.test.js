const { assess, readSettings } = require('../../scripts/check-branch-protection.cjs');

const protectedBranch = {
  required_pull_request_reviews: { required_approving_review_count: 1 },
  required_status_checks: { strict: true, contexts: ['quality'] },
  enforce_admins: { enabled: true },
  allow_force_pushes: { enabled: false },
  allow_deletions: { enabled: false },
};

describe('branch protection is read, not assumed', () => {
  test('the described settings pass', () => {
    const verdict = assess({ repo: { delete_branch_on_merge: true }, protection: protectedBranch });
    expect(verdict.findings.filter((finding) => !finding.ok)).toEqual([]);
    expect(verdict.ok).toBe(true);
  });

  test('an admin-exempt rule fails: that was the shape of the direct push', () => {
    const verdict = assess({
      repo: { delete_branch_on_merge: true },
      protection: { ...protectedBranch, enforce_admins: { enabled: false } },
    });
    expect(verdict.ok).toBe(false);
    expect(verdict.findings.find((finding) => finding.name === 'administrators are not exempt').ok).toBe(false);
  });

  test('a repository that deletes no branches fails even when the rule is well set', () => {
    const verdict = assess({ repo: { delete_branch_on_merge: false }, protection: protectedBranch });
    expect(verdict.findings[0]).toEqual({
      name: 'delete head branch on merge',
      ok: false,
      detail: 'repository setting `delete_branch_on_merge`',
    });
  });

  test('missing protection is a failure that names the branch', () => {
    const verdict = assess({ repo: {}, protection: null, branch: 'release' });
    expect(verdict.ok).toBe(false);
    expect(verdict.findings.some((finding) => finding.detail === 'no protection object for release')).toBe(true);
  });

  test('zero required reviews does not pass as "a pull request is required"', () => {
    const verdict = assess({
      repo: { delete_branch_on_merge: true },
      protection: { ...protectedBranch, required_pull_request_reviews: { required_approving_review_count: 0 } },
    });
    expect(verdict.ok).toBe(false);
  });

  test('readSettings asks for the repository and the branch protection', async () => {
    const seen = [];
    const fetchImpl = async (url) => {
      seen.push(url);
      if (url.endsWith('/protection')) return { ok: true, status: 200, json: async () => protectedBranch };
      return { ok: true, status: 200, json: async () => ({ delete_branch_on_merge: true }) };
    };
    const { repository, protection } = await readSettings({ token: 't', repo: 'o/r', fetchImpl });
    expect(repository.delete_branch_on_merge).toBe(true);
    expect(protection.enforce_admins.enabled).toBe(true);
    expect(seen).toEqual([
      'https://api.github.com/repos/o/r',
      'https://api.github.com/repos/o/r/branches/main/protection',
    ]);
  });

  test('an unprotected repository answers 404 and is reported as missing, not as an error', async () => {
    const fetchImpl = async (url) => (url.endsWith('/protection')
      ? { ok: false, status: 404, json: async () => ({}) }
      : { ok: true, status: 200, json: async () => ({ delete_branch_on_merge: true }) });
    const { protection } = await readSettings({ token: 't', repo: 'o/r', fetchImpl });
    expect(protection).toBeNull();
  });

  test('a failed read is an error, not a pass', async () => {
    const fetchImpl = async () => ({ ok: false, status: 403, json: async () => ({}) });
    await expect(readSettings({ token: 't', repo: 'o/r', fetchImpl })).rejects.toThrow(/403/);
  });
});
