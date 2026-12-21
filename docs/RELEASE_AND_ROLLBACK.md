# Release and rollback procedure

This procedure applies to the Render API and Vercel admin frontend described by `render.yaml` and `admin-crm/vercel.json`. It is an operator checklist; a completed checklist must be attached to the release record. Repository CI does not prove that a live deployment, backup restore, or user acceptance test has occurred.

## Release prerequisites

1. Select one immutable release commit on the approved release branch. Record its full SHA and confirm the working tree/PR contains only reviewed changes.
2. Confirm all required checks pass on that exact SHA:
   - Backend ESLint and Jest
   - Frontend TypeScript, frontend tests and Expo web export
   - CodeQL analysis and zero-open-alert gate
   - Both dependency audits and Gitleaks
3. Review `CHANGELOG.md`'s `[Unreleased]` section. Move the approved entries into a dated release heading and update both `server/package.json` and `admin-crm/package.json` versions consistently when making a versioned release. Create the annotated Git tag only after approval; never reuse a tag.
4. Run `npm run preflight:production` and `npm run verify:indexes` from `server/` against the intended deployment configuration. Do not print or attach secret values.
5. Confirm the most recent database backup and its checksum are available outside the application host and MongoDB failure domain. A local archive or a green backup-script test is not off-site backup evidence.
6. Confirm the latest restore drill, RPO/RTO, on-call owner, rollback owner and incident channel are recorded.
7. **Take a fresh backup immediately before the release, and verify it.** `npm run backup:database` with `BACKUP_CONFIRM=YES`, then `npm run verify:backup -- <archive>` must exit 0. The nightly backup is up to 24 h old; a release that changes a schema deserves a backup taken minutes ago. Record the archive name and checksum in the release record.
8. Review the migration diff and run migrations as a separately approved, backward-compatible release step. Keep `RUN_STARTUP_MIGRATIONS=false`; do not make application startup run production migrations.
9. Rehearse the release on staging: deploy the same tag there, run the migration, and repeat the smoke test in the deployment sequence. Staging shares no database with production.
10. Complete the deployed UAT and manufacturing rehearsal in `production-readiness-uat-and-batch-rehearsal.md`, including a QC-approved and independently released test batch, its printed BMR QR label, public scan result, and QR revocation behavior.

## Deployment sequence

1. Promote the approved commit by hand. Render's production service runs with `autoDeployTrigger: "off"`, so merging to `main` does not deploy: a green pipeline says the commit compiles, not that the release was approved. Deploy the annotated tag (or manually promote the exact SHA that passed checks) from the Render dashboard or API, and record the deployment ID. Staging is the only service that deploys automatically on a green pipeline.
2. Confirm Vercel's production deployment is restricted to `main` and that its report-only CSP response header is present.
3. Deploy the API and frontend using the platform's reviewed deployment controls. Do not paste credentials, DSNs or deployment tokens into Git or CI logs.
4. Wait for Render's `/api/ready` health check. Independently verify:
   - `GET /api/health` returns liveness status, and its `commit` is the SHA recorded in step 1. A deploy that reports the previous commit is a deploy that did not happen.
   - `GET /api/ready` returns HTTP 200 and `ready: true`, and `workload.automationAgeMinutes` is not already past a day.
   - Login/MFA, tenant isolation, dashboard, uploads, print/export and Socket.IO work.
   - Public batch verification returns only the consumer-facing allowlist and reflects expiry, recall and QR revocation.
5. Inspect browser CSP report-only violations on both hosting targets. Only move to enforced CSP after reviewing real production traffic and validating all required script, style, image, font, API and WebSocket origins.
6. Confirm the scheduled production-health workflow can open a deduplicated alert for a failed probe and close it after recovery. Verify the on-call account receives repository notifications; configure provider-native paging separately if required.
7. Record deployment IDs, app version, SHA, migration IDs, health responses, smoke-test evidence and approver.

## Deploy guard

`preDeployCommand` runs `node scripts/pre-deploy-guard.js` before `migrate:production`. The guard is inert unless `REQUIRE_RECENT_BACKUP=true`; with it set, the deploy is refused when `LAST_VERIFIED_BACKUP_AT` (written by the backup workflow) is older than `MAX_BACKUP_AGE_HOURS` (default 26) or missing entirely. A refused deploy fails before any migration runs, which is the point: it converts "we took a backup, I think" into a gate.

Turning it on is a dashboard change, not a code change: set `REQUIRE_RECENT_BACKUP=true` on the production service once the backup workflow reliably publishes `LAST_VERIFIED_BACKUP_AT`. Leave it off until then — an unset timestamp would block every deploy.

## Frontend API endpoint resolution

The admin web build resolves its API origin in this order:

1. `EXPO_PUBLIC_API_URL` at build time — the normal setting for a hosted deployment.
2. `window.__CRM_CONFIG__.apiUrl` at runtime, for repointing an installed build without rebuilding it.
3. The origin that served the page, plus `/api` — the default for an installation where the
   web app and the API share a hostname behind one reverse proxy.

No vendor hostname is compiled into the bundle. If a build has no value and the page has no
origin (for example a server-side render), the client throws immediately with an actionable
message instead of silently calling someone else's server. Confirm the resolved origin in the
browser console before signing in to a new installation.

## Rollback triggers

Initiate rollback for sustained readiness failure, material increase in 5xx/latency, authentication or tenant-isolation regression, incorrect financial posting, QC/release gate bypass, corrupted manufacturing genealogy, or a critical security exposure. The incident owner may choose rollback sooner when customer or product safety is at risk.

## Rollback sequence

1. Declare the incident and stop further releases. Preserve request IDs, timestamps, deployment IDs and sanitized logs.
2. Roll back the Render API and Vercel frontend to the last known-good deployment using their platform dashboards/CLI and the recorded deployment IDs.
3. Do not roll back database data or run destructive migrations automatically. Application rollback is safe only when the release followed the backward-compatible migration rule.
4. If a data restore is required, use the separately approved destructive restore procedure in `OPERATIONS.md`; restore into staging first unless an incident commander authorizes production recovery.
5. Re-check `/api/health`, `/api/ready`, authentication, tenant isolation, critical finance flows, batch release and public QR verification.
6. Keep the release blocked until the root cause is fixed, regression tests are added, and the full required CI suite passes on a new SHA.

## Branch protection the owner should enable

Nothing in this repository can turn these on: branch protection is a GitHub setting, and a
workflow file that claims to enforce it enforces nothing. Until they are enabled, every rule
in this document is a convention that a tired person at 11pm can skip.

Set them in GitHub → Settings → Branches → Add branch protection rule, for `main`:

| Setting | Value | Why |
|---|---|---|
| Require a pull request before merging | on | The programme has already had one 309-file change land with no review |
| Required approvals | 1 | One reader catches the flag that was never documented |
| Dismiss stale approvals on new commits | on | An approval of a different diff is not an approval |
| Require review from Code Owners | on | `.github/CODEOWNERS` names the ledger, consent, decision and automation paths; this is what makes it binding |
| Require status checks to pass | on, with `Backend lint and tests`, `Backend coverage floor`, `Frontend typecheck and web build`, `Documentation counts and links`, `Pull request size` | These are the job names in `.github/workflows/quality.yml`; a name that does not match the job silently enforces nothing |
| Require branches to be up to date before merging | on | Otherwise two green PRs merge into a red `main` |
| Require conversation resolution | on | The comment that found the bug is the one that gets resolved by accident |
| Do not allow bypassing the above settings | on, including administrators | The owner is the most likely person to bypass at 11pm |
| Allow force pushes | off | A force push erases the evidence a rollback would need |
| Allow deletions | off | A deleted `main` is a restore drill nobody scheduled |

Also, in Settings → Actions → General, set the workflow token to read-only by default, so a
workflow that gains a write permission has to ask for it in its own file.

**Owner action:** enable the rules above and record a screenshot with the release record. This
entry stays open until that screenshot exists.

## Release record

Record: release version/tag, full SHA, PR, CI run URLs, deploy IDs, migration IDs, backup archive/checksum and off-site location, restore-drill date/RPO/RTO, UAT evidence, CSP review, alert test, rollback owner, release approver and timestamps.

## Branch and pull-request hygiene

A release is only as reviewable as the branch it came from.

- **Size.** `scripts/check-pr-size.js` measures every pull request against `origin/main` and warns above the cap (the `pr-size` job is advisory, never a failure). A change that cannot fit is split into a stack — one branch per concern, each merged into the next — rather than one branch with a story attached.
- **Branches.** `node scripts/list-stale-branches.js` sorts every local and remote branch into *merged into the base* (safe to delete), *no commit for 30+ days* (decide), and *still moving*. It never deletes: `git branch -d` and `git push <remote> --delete` stay a human decision, because a script that deletes branches will eventually delete one somebody was still using.
- **CI coverage.** `quality.yml` and `security-audit.yml` run on `main` and on `work/`, `ws/`, `project/`, `refactor/`, `audit/`, `perf/`, `fix/` and `feat/` branches. A branch outside those prefixes gets no checks at all, and a green tick that never ran is worse than a red one.

## External evidence still required

The repository cannot independently verify provider secrets, active production URLs, Render/Vercel deployment history, live CSP reports, remote monitoring DSN/event delivery, off-site backup storage, or a real restore drill. The release owner must attach those records before declaring the deployment operationally production-ready.
