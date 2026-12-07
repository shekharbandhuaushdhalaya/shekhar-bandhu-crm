# Shekhar Bandhu CRM — Project Status

**Working branch:** `audit/production-readiness`  
**Status date:** 2026-12-07  
**Current milestone:** Phase 2 in progress; latest CI validation passed

## Project objective

Maintain a reliable, accessible CRM and operational workspace for Shekhar Bandhu Aushadhalaya, including sales, customer/vendor management, inventory, manufacturing, quality/compliance, medical-representative workflows, finance and public batch verification.

## Delivery phases

| Phase | Focus | Current status |
|---|---|---|
| 1 | Application reliability, UX and performance | Complete — all three GitHub Actions workflows passed on `5bdc05057139e09bd0bf250787ac0ae763263d9d` |
| 2 | Security, correctness and automated quality gates | Complete — all three GitHub Actions workflows passed on `10b3fb6c68473a22e0e17714016a9402e0ad3575` (204 backend suites / 1,059 tests) |
| 3 | Operations, deployment validation and release readiness | Pending deployment/provider evidence |

The detailed scope, exit criteria and execution rules are maintained in [`docs/PRODUCTION_READINESS_PHASE_PLAN.md`](docs/PRODUCTION_READINESS_PHASE_PLAN.md). The complete findings and accepted follow-ups are maintained in [`docs/PRODUCTION_READINESS_AUDIT.md`](docs/PRODUCTION_READINESS_AUDIT.md).

## Phase 1 implementation summary

### Reliability and request lifecycle
- Added stale-response and unmount protection across dashboard analytics, Sales Intelligence, Receivables Ageing, AI Analytics, Purchase Requisitions, warehouse management, GRN, incoming QC, Compliance, Medical Representatives, Campaigns and Medical Representative My Day.
- Added single-flight dashboard refresh, visible refresh failures, and an actionable retry for partial Compliance data-load failures.
- Preserved existing lazy loading for secondary dashboard analytics and request sequencing for date-sensitive analytics.

### Dashboard maintainability
- Reduced `admin-crm/app/index.tsx` from approximately 1,750 to 1,240 lines.
- Extracted reusable pulse metrics, pipeline/activity/stock/expiry cards, and monthly-sales/ledger charts into `admin-crm/components/dashboard/`.
- Added regression tests to preserve the component boundary and existing accessible drilldowns.

### Navigation and accessibility
- Added expandable, permission-filtered workspace groups and accessible child-route controls to the shared Sidebar used by desktop navigation and the mobile More drawer.
- Standardized login field labels and selected page-level actions with shared form/button primitives.
- Added accessible labels and hints to the Medical Representative sample-quantity increment control.
- Reduced the dashboard UI-conformance colour baseline only after measuring the current count; no baseline expansion was used to suppress findings.

### Reliability and operational hardening already in the branch
- Shared DataTable loading skeleton and sticky-header behavior.
- Accessible offline-state feedback, stable socket listener cleanup and coalesced cache invalidation.
- Password recovery and MFA hardening, per-firm request throttling, safer print HTML, health/readiness checks and development-only database index verification.
- Database backup/verification/restore runbook and CSP report-only configuration.

## Accepted Phase 1 follow-ups

These remain visible in the audit and are not represented as completed:
- Incremental migration of remaining ordinary legacy modals to AppModal after reviewing keyboard, backdrop, Android-back and submit behavior. Native image previews, global loading overlay, navigation drawer and selected full-screen manufacturing/BMR forms may remain native modals.
- Screen-by-screen loading-state inventory for custom lists that do not use DataTable/TableSkeleton.
- Review remaining intentional brand colours and theme-token drift.
- Further extraction of large manufacturing and marketing dashboard tab bodies.

## Manufacturing traceability requirement

Preserve the requested AYUSH manufacturing upgrade: generate a QR code from the provided batch number, print the QR with a label on the Batch Manufacturing Record (BMR) after QC signoff, and have a scan resolve to the approved medicine and batch details. Implementation and regulatory validation must be tracked as a separate feature requirement; this status document does not claim it is already delivered.

## Phase 2 completion evidence

Phase 2 is complete on `10b3fb6c68473a22e0e17714016a9402e0ad3575`. GitHub Actions runs `47857014638` (project quality), `47857014940` (CodeQL), and `47857014561` (dependency and secret security) all passed on the same commit. Backend ESLint/Jest passed (204 suites, 1,059 tests); frontend TypeScript, unit tests and web export passed; CodeQL zero-open-alert enforcement, both npm audits and Gitleaks passed. Focused tests cover MFA TOTP timing-safe comparison, print HTML escaping/signature URL validation, and password-reset expiry, failed-attempt increments, maximum attempts, successful completion, session revocation and replay rejection.

## Phase 3 remaining work

- Validate CSP against deployed environments.
- Integrate privacy-safe remote error monitoring for frontend and backend.
- Configure encrypted off-site backup scheduling, retention and alerts, and prove a restore drill.
- Complete release and rollback readiness with staging evidence.

The requested batch-number QR label on the BMR after QC signoff, with scan-to-approved-batch details, remains a separate manufacturing feature requirement and is not part of the Phase 2 security completion claim.

## Change and release discipline

- Keep work on `audit/production-readiness`; do not merge to `main` without explicit instruction.
- Update the audit, phase plan, this file and `CHANGELOG.md` alongside cohesive changes.
- CI, deployment, monitoring, backup automation and restore readiness are only complete when supported by current workflow or environment evidence.
