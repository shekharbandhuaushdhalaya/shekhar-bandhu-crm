#!/usr/bin/env node
/**
 * Reads the branch protection that GitHub actually has, because a setting described in
 * CONTRIBUTING.md and a setting applied to the repository are different claims.
 *
 *   GITHUB_TOKEN=... node scripts/check-branch-protection.cjs [--branch main] [--json]
 *
 * Without a token it says so and exits 2: an unchecked setting is not a passing one.
 */
const DEFAULT_BRANCH = 'main';

function assess({ repo, protection, branch = DEFAULT_BRANCH }) {
  const findings = [];
  const add = (name, ok, detail) => findings.push({ name, ok, detail });

  add('delete head branch on merge', repo?.delete_branch_on_merge === true,
    'repository setting `delete_branch_on_merge`');

  if (!protection) {
    add('protection exists', false, `no protection object for ${branch}`);
    return { ok: false, findings };
  }

  const reviews = protection.required_pull_request_reviews;
  add('pull request required', Boolean(reviews), 'required_pull_request_reviews');
  if (reviews) {
    add('one approving review', (reviews.required_approving_review_count ?? 0) >= 1,
      `required_approving_review_count=${reviews.required_approving_review_count ?? 0}`);
  }

  add('status checks required', protection.required_status_checks !== null && protection.required_status_checks !== undefined,
    'required_status_checks');
  add('administrators are not exempt', protection.enforce_admins?.enabled === true, 'enforce_admins');
  add('force pushes refused', protection.allow_force_pushes?.enabled !== true, 'allow_force_pushes');
  add('deletions refused', protection.allow_deletions?.enabled !== true, 'allow_deletions');

  return { ok: findings.every((finding) => finding.ok), findings };
}

async function readSettings({ token, repo, branch = DEFAULT_BRANCH, base = 'https://api.github.com', fetchImpl = fetch }) {
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'shekhar-bandhu-crm-branch-protection' };
  if (token) headers.authorization = `Bearer ${token}`;
  const readJson = async (url, { allow404 = false } = {}) => {
    const response = await fetchImpl(url, { headers });
    if (allow404 && response.status === 404) return null;
    if (!response.ok) throw new Error(`GET ${url} answered ${response.status}`);
    return response.json();
  };
  const repository = await readJson(`${base}/repos/${repo}`);
  const protection = await readJson(`${base}/repos/${repo}/branches/${branch}/protection`, { allow404: true });
  return { repository, protection };
}

module.exports = { assess, readSettings };

if (require.main === module) {
  const argv = process.argv.slice(2);
  const flag = (name) => { const i = argv.indexOf(name); return i === -1 ? undefined : argv[i + 1]; };
  const repo = flag('--repo') || process.env.GITHUB_REPOSITORY;
  const branch = flag('--branch') || DEFAULT_BRANCH;
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;

  if (!repo) { console.error('branch-protection: pass --repo owner/name or set GITHUB_REPOSITORY'); process.exit(2); }
  if (!token) { console.error('branch-protection: set GITHUB_TOKEN; an unchecked setting is not a passing one'); process.exit(2); }

  readSettings({ token, repo, branch })
    .then(({ repository, protection }) => {
      const verdict = assess({ repo: repository, protection, branch });
      if (argv.includes('--json')) { console.log(JSON.stringify(verdict, null, 2)); }
      else {
        for (const finding of verdict.findings) console.log(`${finding.ok ? 'PASS' : 'FAIL'}  ${finding.name}  (${finding.detail})`);
      }
      process.exit(verdict.ok ? 0 : 1);
    })
    .catch((error) => { console.error(`branch-protection: ${error.message}`); process.exit(3); });
}
