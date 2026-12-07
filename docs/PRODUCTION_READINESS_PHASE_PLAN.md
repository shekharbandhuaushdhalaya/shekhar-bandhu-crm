# Production Readiness — Three-Phase Completion Plan

**Working branch:** audit/production-readiness  
**Baseline audit:** docs/PRODUCTION_READINESS_AUDIT.md  
**Planning date:** 2026-12-07

This plan consolidates the remaining audit work into three delivery phases. Each phase is a coherent implementation and verification milestone. A phase is not considered complete merely because code or documentation has been committed.

## Current execution status (2026-12-07)

| Phase | Status | Evidence / remaining gate |
|---|---|---|
| Phase 1 — Application reliability, UX and performance | **In progress** | Reliability improvements are recorded for Sales Intelligence, Receivables Ageing, AI Analytics, Inventory Dispatch, Purchase Requisitions and warehouse management. Dashboard MR & Field analytics now guards stale requests and unmounts; pull-to-refresh is single-flight and unmount-safe. The first dashboard widget (`DashboardPulseMetric`) has been extracted. Dashboard refresh is single-flight and unmount-safe. Medical Representative My Day now invalidates pending representative/workboard requests on unmount. Quality, CodeQL and security workflows now include `audit/**`. Remaining: further dashboard extraction, remaining screen review, modal/UI conformance and accessibility work. The first CI run passed backend lint/Jest and CodeQL, but exposed three frontend TypeScript import errors; those imports have been corrected on the branch and fresh checks are pending. |
| Phase 2 — Security, correctness and automated quality gates | **Queued** | Prior hardening is present in the branch, but current CodeQL alert inventory and fresh automated test/build results have not yet been verified. The initial push-triggered run completed: CodeQL passed; backend lint/Jest passed; Gitleaks and both dependency audits passed; frontend typecheck failed on three missing imports, now corrected in the branch. Fresh workflow results on the corrected head are still required. |
| Phase 3 — Operations, deployment validation and release readiness | **Queued** | CSP deployment inspection, remote monitoring provider integration, automated backup infrastructure and staging restore evidence require deployment/provider access. |

**Latest verified workflow head before the TypeScript import fixes:** c7ecf9f745a4570871f23fe79b9da330a9a61025. The import fixes have since been committed; their latest head and CI results must be rechecked.  
**Verification caveat:** No CI run or status check was reported for this commit. Code changes have not been locally executed in this workflow; automated verification remains an explicit phase gate.

## Phase 1 — Application reliability, UX and performance

**Objective:** Make the day-to-day CRM workflows predictable, responsive and maintainable.

Scope:
- Finish the screen-by-screen reliability review: actionable errors, retry paths, duplicate-submit prevention, stale-response protection and safe unmount handling.
- Complete the dashboard reliability and performance work, including lazy secondary analytics, request lifecycle safeguards, date-filter behavior and a maintainable component structure.
- Close remaining high-impact UI consistency and accessibility issues, including modal migration where it improves workflow consistency, loading-state coverage and theme-token drift.
- Review mobile navigation grouping and the remaining accessibility findings.
- Keep the production-readiness audit and changelog synchronized with implemented work.

Exit criteria:
- No known unguarded high-impact asynchronous workflow found in the reviewed screens.
- Dashboard sections load only when needed, ignore stale requests, and have clear failure/retry behavior.
- Dashboard component extraction preserves existing permissions, routes, data semantics and responsive behavior.
- Relevant UI conformance checks pass, or any remaining exception is explicitly documented with rationale.

## Phase 2 — Security, correctness and automated quality gates

**Objective:** Close security and correctness risks and prove the application with repeatable automated checks.

Scope:
- Re-scan current CodeQL alerts and resolve all actionable findings on this branch before unrelated cleanup.
- Review authentication, password recovery, MFA, tenant isolation, rate limiting, print/export HTML, file handling and public batch-verification data exposure.
- Add or repair focused regression tests for each security/correctness fix.
- Run backend Jest, frontend Jest, UI conformance, TypeScript checks, lint and production builds; repair failures rather than suppressing them.
- Review workflow configuration so CI actually runs for the branch and reports meaningful status checks.

Exit criteria:
- No actionable CodeQL alerts remain in the target branch, or any accepted exception is documented with evidence and owner.
- All required automated suites and builds pass on the final phase commit.
- No test is skipped, weakened or baseline-expanded merely to make CI green without a reviewed justification.
- The final commit has fresh successful GitHub Actions results.

## Phase 3 — Operations, deployment validation and release readiness

**Objective:** Verify the production environment can be deployed, monitored, recovered and maintained safely.

Scope:
- Deploy and validate report-only CSP on each frontend hosting target; inspect real browser violations across authentication, dashboard, uploads, print/export and Socket.IO, then tighten policy safely.
- Select and integrate remote error monitoring for web/native frontend and Node backend, with privacy-safe capture, release identifiers, source maps and alert routing.
- Configure automated encrypted off-site database backups, retention, backup-age alerts and restore drills.
- Validate health/readiness probes, deployment environment variables, secrets, CORS/proxy settings, upload behavior and operational runbooks.
- Complete release versioning, changelog review, release notes and go-live checklist. Preserve the manufacturing traceability requirement: batch-number QR label generated on the BMR after QC signoff, with a scan resolving to the approved medicine/batch details.

Exit criteria:
- Staging deployment passes smoke tests and CSP validation without blocking required workflows.
- Backup automation and a documented restore drill are evidenced.
- Monitoring and alert routing are tested without leaking sensitive data.
- Release checklist, rollback procedure, operational ownership and version/tag are recorded.

## Execution rules

1. Work sequentially: finish Phase 1 before declaring Phase 2 complete, and finish Phase 2 before declaring Phase 3 complete.
2. Keep all work on audit/production-readiness; do not merge to main unless explicitly requested.
3. Prefer cohesive commits per deliverable; update the audit and changelog alongside implementation.
4. Never claim tests, CI, deployment, backup automation or monitoring are verified unless the corresponding tool output or deployment evidence confirms it.
5. Mark externally dependent tasks as blocked on deployment/provider access, not complete.
