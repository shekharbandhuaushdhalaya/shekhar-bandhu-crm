# Production Readiness — Three-Phase Completion Plan

**Working branch:** audit/production-readiness  
**Baseline audit:** docs/archive/PRODUCTION_READINESS_AUDIT.md  
**Planning date:** 2026-12-07

This plan consolidates the remaining audit work into three delivery phases. Each phase is a coherent implementation and verification milestone. A phase is not considered complete merely because code or documentation has been committed.

## Current execution status (2026-12-07)

| Phase | Status | Evidence / remaining gate |
|---|---|---|
| Phase 1 — Application reliability, UX and performance | **Complete — CI verified** | Dashboard route reduced from ~1,750 to 1,240 lines with six extracted widgets across three component modules. Added expandable permission-filtered navigation groups. Reliability guards now cover dashboard, Sales Intelligence, Ageing, AI Analytics, Inventory Dispatch, Purchase Requisitions, warehouse management, GRN, incoming QC, Compliance, Medical Representatives, Campaigns and My Day. Compliance partial-load errors have a working retry action. UI-conformance baseline only shrank after measured cleanup. Accepted follow-ups (incremental raw-modal migration, custom-list skeleton inventory, documented brand/theme exceptions and further large-tab extraction) are non-blocking and tracked in the audit. |
| Phase 2 — Security, correctness and automated quality gates | **Complete — CI verified** | Focused tests now cover MFA TOTP timing-safe comparison and permitted time-step evaluation, print HTML escaping and signature image allowlisting, and password-reset expiry, failed attempts, limit handling, successful completion, session revocation and replay rejection. Latest commit `10b3fb6c68473a22e0e17714016a9402e0ad3575` passed all three workflows: backend ESLint/Jest (204 suites, 1,059 tests), frontend TypeScript/tests/web export, CodeQL zero-open-alert enforcement, both npm audits and Gitleaks. |
| Phase 3 — Operations, deployment validation and release readiness | **Repository work implemented; deployment evidence pending** | Added scheduled encrypted MongoDB backup workflow (self-hosted runner + rclone crypt remote), checksum-verified local retention pruning, backup failure/recovery alerts, report-only CSP regression checks, production health/deployment alert workflow, and formal release/rollback procedure. Remaining: configure runner/secrets/remote, select and configure remote error-monitoring provider, inspect live CSP, verify production health alerts, and attach a real off-site backup/restore-drill and staging/UAT evidence. |

**Phase 1 verified commit:** `5bdc05057139e09bd0bf250787ac0ae763263d9d`. GitHub Actions runs 47817746912 (project quality), 47817746743 (CodeQL), and 47817746721 (dependency and secret security) all completed successfully on this exact commit. Backend ESLint/Jest, frontend TypeScript, frontend unit tests, Expo web export, Expo tooling verification, both npm dependency audits, Gitleaks and CodeQL passed.
**Verification caveat:** This closes Phase 1's repository-level exit criteria. It does not certify deployment/provider-dependent Phase 3 work. Verification was performed by GitHub Actions on the recorded commit; no separate local execution is claimed.

## Additional delivery track — real-world operating scenarios

**Status: In progress; separate from the three completed repository phases.** The three-phase production-readiness plan established baseline reliability, security and operational automation. The additional scenario pass now challenges end-to-end business behavior under actual operating conditions: cross-firm references, permission separation, partial GRNs, concurrent stock issues, lot expiry/recall, BOM changes, production shortages/cancellations, failed QC/retests, release gates, duplicate/out-of-order payments, offline retries, process crashes and backup restoration.

The scenario matrix and evidence ledger are maintained in [`docs/archive/REAL_WORLD_SCENARIO_AUDIT.md`](REAL_WORLD_SCENARIO_AUDIT.md). Quality-audit assignments and training-record operators are checked against active firm membership, audit locations are tenant-scoped, and inventory reconciliation compares stored and ledger-only lots using bounded tenant-scoped aggregation. Idempotent requests abandoned for more than 15 minutes move to `needs_review`; an administrator/owner-only operator queue now resolves ambiguous outcomes with a reason and reconciliation reference without replaying the original key. Razorpay checkout verification checks provider-side capture and exact INR amount, webhook events support stale-claim recovery with attempt tokens, and overpayments remain unallocated customer credit. A read-only sales-fulfilment report now correlates invoices, dispatch/delivery, returns/QC, credit notes and payment allocations. Public batch QR verification now returns `EXPIRY_UNKNOWN` rather than verified when expiry evidence is absent or invalid. These changes have focused regression coverage and the latest QR-expiry PR passed all required CI workflows.

Remaining in this track: production-like reconciliation query-plan/load verification, live Razorpay sandbox/webhook delivery, settlement/refund/chargeback handling and finance UAT, plus the wider scenario catalogue. The operator workflow for `needs_review` outcomes and read-only sales-fulfilment reconciliation are implemented; neither automatically changes stock or accounting balances.

**Exit criteria:** Each scenario has explicit expected business behavior, tenant/permission checks, negative and retry/concurrency regression tests where applicable, CI evidence on the exact branch head, and staging evidence for environment-dependent behavior. This track does not certify AYUSH/GMP/legal compliance and does not replace quality/regulatory approval or production UAT.

### Medical Representative field-operations track

**Status: scenario defined; implementation hardening in progress.** Review the MR workflow as a field-sales operation, not a collection of attendance and visit screens. Scope includes MR onboarding/deactivation, effective territory and account assignment, tour-plan approval, attendance and privacy-aware location evidence, doctor/chemist/stockist visits, approved product detailing, follow-up tasks, batch/expiry-aware promotional samples, recipient acknowledgement, order/quote capture, expense maker-checker approval, target attribution, returns/recalls, offline retry and manager dashboards.

Initial code fixes corrected tour-plan status persistence and valid GPS coordinate handling. The scenario audit identified unresolved security and operational gaps: fail-open self-scope for users without an MR mapping, destructive deletion of field history, sample quota concurrency, sample/visit edit reconciliation, client-controlled GPS evidence, missing sample return/recall coverage, and sales/commission calculations that need posted-order/invoice reconciliation. These are recorded as RWA-005 in the scenario audit.

**Exit criteria:** every MR route has an explicit firm/role/self-scope rule; MR deactivation preserves audit and financial/sample history; sample issue/consumption/return is batch-traceable and transaction-safe; quota enforcement survives concurrent requests; visit and expense history is corrected by auditable reversals; order and commission metrics reconcile to posted commercial records; mobile/offline and manager workflows pass focused regression tests and staging UAT. Promotional content and sample policies require quality/legal approval. This work does not certify regulatory compliance.

## Phase 1 — Application reliability, UX and performance

**Objective:** Make the day-to-day CRM workflows predictable, responsive and maintainable.

Scope:
- Finish the screen-by-screen reliability review: actionable errors, retry paths, duplicate-submit prevention, stale-response protection and safe unmount handling.
- Complete the dashboard reliability and performance work, including lazy secondary analytics, request lifecycle safeguards, date-filter behavior and a maintainable component structure.
- Close high-impact UI consistency and accessibility issues, including shared field labels, labelled action controls, and accessible navigation group expansion.
- Review mobile navigation grouping, request lifecycle safety and the remaining accessibility findings.
- Record non-blocking legacy-modal, custom-list skeleton and intentional brand-colour exceptions explicitly rather than weakening conformance checks.
- Keep the production-readiness audit and changelog synchronized with implemented work.

Exit criteria:
- No known unguarded high-impact asynchronous workflow found in the reviewed screens.
- Dashboard sections load only when needed, ignore stale requests, and have clear failure/retry behavior.
- Dashboard component extraction preserves existing permissions, routes, data semantics and responsive behavior.
- Relevant UI conformance checks pass, or any remaining exception is explicitly documented with rationale.
- All accepted Phase 1 follow-ups are visible in the audit and are not misrepresented as completed.

## Phase 2 — Security, correctness and automated quality gates

**Implementation and verification completed (2026-12-07):** MFA login, setup verification and self-service disable endpoints share a 10-attempt / 15-minute IP limiter; password-reset request and completion endpoints share a 5-attempt / 15-minute IP limiter. Payment gateway order-creation, payment-verification and webhook failure responses return controlled errors instead of raw exception messages. Tenant-scoped public batch verification, the consumer-field allowlist, production fail-closed public tenant binding, image content-signature checks, firm-scoped authentication and atomic refresh-token rotation were reviewed. Added focused regression tests for MFA timing-safe comparison and all permitted time steps, print HTML escaping/signature source validation, and password-reset expiry, failed-attempt increments, attempt-limit handling, successful completion, refresh-session revocation and replay rejection.

**Phase 2 completion commit:** `10b3fb6c68473a22e0e17714016a9402e0ad3575`. GitHub Actions runs `47857014638` (project quality), `47857014940` (CodeQL), and `47857014561` (dependency and secret security) all completed successfully on this exact commit. Backend ESLint/Jest passed (204 suites, 1,059 tests); frontend TypeScript, unit tests and web export passed; CodeQL analysis and zero-open-alert enforcement passed; both npm audits and Gitleaks passed. All Phase 2 repository-level exit criteria are satisfied.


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

**Phase 2 exit result:** Complete. The final commit passed every required automated check, no CodeQL alerts remain under the branch gate, and focused regression coverage is in place for the identified MFA, print and password-reset verification gaps.

## Phase 3 — Operations, deployment validation and release readiness

**Repository implementation status (2026-12-07):** Implemented and CI-verified the repository-controlled portions of the phase. Added a daily encrypted backup workflow with explicit external prerequisites, verified local backup retention pruning, backup failure/recovery GitHub issue alerts, Vercel/Nginx report-only CSP regression tests, BMR print HTML escaping/QR-image validation and failure-tolerant QR rendering, plus `docs/RELEASE_AND_ROLLBACK.md`. Existing health/readiness endpoints and `.github/workflows/production-health-alerts.yml` provide liveness/readiness and production/deployment-gate alerts.

**CI verification:** Commit 0fbdb015cf23402038b1d589d1ea71d7390ccce4; project quality 47863683713, CodeQL/zero-alert gate 47863683606, and dependency/secret security 47863683497 all passed. Backend ESLint/Jest: 206 suites and 1,067 tests; frontend TypeScript, 131 tests and web export; CodeQL zero-alert gate, both npm audits and Gitleaks all passed.

**External completion gates (not represented as complete):**
- Configure the dedicated self-hosted runner labelled `backup`, install `mongodump` and `rclone`, add the `MONGODB_URI` and `RCLONE_CONFIG_BASE64` secrets plus `RCLONE_REMOTE_PATH` variable, and verify a real encrypted upload.
- Select and configure a privacy-reviewed remote error-monitoring provider for Expo web/native and Node server; add SDK/lockfile changes, deployment DSNs, source-map/release setup and prove alert delivery in staging.
- Deploy the Vercel/Nginx CSP report-only policy, inspect browser violations across login, dashboard, upload, print/export and Socket.IO, then tighten and enforce only after evidence-based review.
- Confirm production health probes and GitHub issue notifications reach the named on-call owner.
- Complete and attach an actual staging backup restore drill with achieved RPO/RTO, end-to-end UAT and manufacturing rehearsal, including QR label scan and revocation checks.
- Record approved release version/tag, deployment IDs, rollback owner and release approval.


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
