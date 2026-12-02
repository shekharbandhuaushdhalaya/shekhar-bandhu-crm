# First-Run UX and Multi-Client Onboarding

## Goal

Make the CRM understandable to first-time staff while making it straightforward and safe to onboard additional client firms. This work is additive and backward-compatible. Existing production data and workflows take precedence over convenience.

## Current architecture observed on main

- Firms are represented by `Firm`.
- User-to-firm membership, role, permissions, default selection, and active state are represented by `UserFirm`.
- JWT authentication resolves the requested firm through an active membership and rejects an explicit firm selection without membership.
- Tenant context is propagated through `AsyncLocalStorage`.
- The tenant Mongoose plugin scopes model operations to the active firm and prevents tenant ownership changes from an ordinary tenant context.
- The admin app already persists the active firm's display/configuration details and supports firm switching.

These existing primitives should be extended rather than replaced. Before changing onboarding or firm switching, trace the existing invitation, user creation, firm creation, settings, and authorization routes end-to-end.

## Product outcomes

1. A first-time user can understand the dashboard, find core modules, and complete common tasks without training.
2. A new client can be onboarded through a guided, validated setup journey.
3. Each client has a clearly defined firm/workspace, with explicit user memberships and role-based access.
4. Existing users who belong to one firm continue to sign in and work as they do today.
5. Users belonging to multiple firms can select only firms for which they have an active membership.
6. Existing data remains attached to its current firm and is never silently reassigned, reset, overwritten, or deleted.

## Proposed delivery sequence

### 0. Baseline and data-safety audit

- Map all routes and UI screens involved in firm creation, user creation/invitation, login, firm switching, settings, and tenant-scoped records.
- Record existing firm counts, user counts, membership counts, and per-firm record counts in a read-only diagnostic; never log sensitive customer data.
- Identify legacy records without a firm association and determine their ownership from reliable evidence before proposing any backfill.
- Verify backup/restore readiness and define a rollback plan before any schema or data migration.
- Add regression tests for existing single-firm login, multi-firm switching, authorization, and tenant isolation.

### 1. Shared usability foundations and code refactoring

- Audit route navigation and common page patterns.
- Prefer the existing shared primitives: `PageHeader`, `WorkspaceButton`, `WorkspacePrimitives`, `FormField`, `AppTextInput`, `ListToolbar`, `DataTable`, `StatusPill`, `EmptyState`, `WorkspaceLoading`, `WorkspaceError`, `ConfirmDialog`, and `AppModal`.
- Extend shared components when a repeated pattern is genuinely common; avoid creating one-off components that merely move duplication elsewhere.
- Replace duplicated page-specific buttons, headers, quick actions, loading/empty/error states, status indicators, and form controls with shared components where behavior can remain identical.
- Centralize repeated formatting, validation, status mapping, permission-aware navigation, and data-fetch lifecycle logic into typed utilities/hooks when this reduces drift.
- Keep business rules in existing domain/service layers; presentation components must not calculate stock, GST, pricing, production formulas, or tenant authorization.
- Remove dead styles/imports and consolidate duplicate helpers only after checking all call sites.
- Keep component props typed, accessible, responsive, and theme-aware; avoid broad `any` types in new code.
- Audit route navigation and common page patterns.
- Standardize page titles, primary actions, form labels, validation, loading/error/empty states, tables, dialogs, and responsive layouts.
- Use plain-language labels, contextual help, and accessible controls.
- Preserve existing route paths, API contracts, permission checks, and business calculations.

### 2. Beginner-friendly core workflows

- Simplify dashboard information hierarchy and role-appropriate quick actions.
- Improve customer, sales, purchase, inventory, and manufacturing workflows with progressive disclosure and guided steps.
- Explain stock availability/reservations and production requirements before consequential actions.
- Preserve BOM/production formula parity, GST behavior, stock reservation lifecycle, audit trails, and idempotency.

### 3. Multi-client onboarding

- Provide a guided client workspace setup using the existing Firm model and validated server-side creation flow.
- Capture only essential business details initially; allow remaining settings to be completed later.
- Invite or create the first client administrator with an explicit firm membership.
- Provide a clear invitation/activation and first-login experience.
- Support subsequent staff invitations and role/permission assignment.
- Provide a firm selector only when the authenticated user has multiple active memberships.
- Make onboarding resumable and idempotent so retries do not create duplicate firms, memberships, or users.
- Keep platform-level administration separate from client-level administration; do not grant cross-client access by default.

### 4. Release and verification

- Run targeted frontend tests, typecheck, production build, backend Jest/lint, tenant-isolation tests, and security workflows.
- Test a legacy existing firm and a newly onboarded firm side-by-side.
- Verify users cannot read or mutate another firm's records by changing request headers, IDs, URLs, or client-side state.
- Verify no existing records were modified by onboarding.
- Deploy only after review and green required checks; retain a documented rollback path.

## Non-negotiable data and tenant safeguards

- No destructive migrations, collection drops, bulk tenant reassignment, database resets, or production reseeding.
- No automatic assignment of unscoped legacy records to a newly created or default firm.
- No client-side-only tenant isolation; all authorization and membership checks remain server-side.
- Never trust a submitted `firmId` as proof of access.
- A user can access a firm only through an active `UserFirm` membership.
- Existing firm IDs and existing record ownership remain stable.
- Schema changes must be additive where possible, with safe defaults and backward-compatible reads.
- Any required data migration must be separately reviewed, backed up, dry-run, measurable, and explicitly approved before production execution.
- Do not alter accounting, GST, inventory, manufacturing, or compliance calculations as part of visual simplification.

## Initial acceptance criteria

- The onboarding flow can create a new firm and its first administrator without changing existing firm/user/business records.
- Duplicate submissions and retries do not create duplicate tenants or memberships.
- Existing single-firm users continue to authenticate and use the CRM without a forced re-onboarding.
- Multi-firm users can switch only to firms for which they have active memberships.
- Cross-tenant access tests pass for read, create, update, delete, aggregate, and bulk-write paths.
- First-time users can identify the primary navigation and complete the key guided workflows.
- All relevant CI checks pass; no merge to main occurs without explicit approval.
