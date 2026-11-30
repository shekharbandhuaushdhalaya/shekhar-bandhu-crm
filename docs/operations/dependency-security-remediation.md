# Dependency security remediation

## Current baseline

The first dedicated dependency-audit run on `work/prod-readiness-ops` (commit `044b1227c3af9d7d2c03a547615fe5809ca12cd3`) failed as expected:

- Admin frontend: 23 advisories (13 moderate, 9 high, 1 critical).
- Backend: 17 advisories (8 moderate, 8 high, 1 critical).
- The secret scan passed.
- CodeQL analysis and the existing project quality workflow passed.

These counts are a dated baseline from that CI run, not a guarantee of the current advisory count. Re-run the audit against the current lockfiles before selecting upgrades.

## Remediation procedure

1. Create a focused dependency-remediation branch from the intended integration branch.
2. Run `npm ci` and `npm audit --json` independently in `server/` and `admin-crm/`; retain the reports as CI artifacts or attach redacted reports to the PR.
3. Apply non-breaking lockfile updates first with `npm audit fix` (never use `--force` as a blanket fix).
4. Review every direct and transitive version change. Identify which direct dependency introduces each vulnerable transitive package.
5. Run backend lint/tests and frontend typecheck/build. Add focused regression tests where upgrades affect request parsing, uploads, database queries, authentication, or Expo build tooling.
6. Re-run `npm audit --audit-level=high` in both package roots. Do not suppress findings or lower the threshold to obtain a green check.
7. For remaining advisories that require a major upgrade, open separate, narrowly scoped PRs with compatibility notes and migration/testing evidence. In particular, assess the Mongoose 7 to 8/9 upgrade separately from the Express 4 / qs and Expo toolchain dependency paths.
8. Record accepted residual risks with package, advisory, reachability/exposure analysis, owner, compensating control and expiry date. Do not label an unremediated critical/high advisory as resolved.

## Automation

Dependabot is configured for weekly updates in both npm package roots. Patch/minor updates are grouped by production/development dependency type; major upgrades remain separate for deliberate compatibility review.

GitHub Dependabot security updates and repository-level security settings must also be enabled by a repository administrator where supported. A checked-in Dependabot version-update configuration does not itself prove that security-update alerts are enabled.

## Acceptance

P4 dependency security is not complete until both package audits pass the agreed severity threshold, all remaining findings have documented owner-approved exceptions, and the secret-scan and CodeQL workflows remain green on the final commit.
