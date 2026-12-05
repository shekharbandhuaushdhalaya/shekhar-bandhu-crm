# Current-State Audit: UX and Multi-Client Onboarding

Audit baseline: `main` at `1a2ba6932442b0a513d475162dc400ee7d89c003` (2026-12-02).

## Confirmed tenant architecture

- `server/models/Firm.js` stores a firm/workspace and its business identity and locale fields.
- `server/models/UserFirm.js` stores user-to-firm membership, firm-specific role, permissions, default selection, active state, and last selection. A unique compound index prevents duplicate membership for the same user and firm.
- `server/middleware/authenticateJWT.js` resolves an explicitly requested firm only when the user has an active membership. It rejects an unauthorized explicit firm selection rather than silently falling back.
- `server/utils/tenantContext.js` carries tenant context through `AsyncLocalStorage`.
- `server/utils/tenantPlugin.js` adds firm scoping to tenant-aware model queries and writes and rejects tenant ownership mutation.
- `server/routes/auth/auth.js` already exposes the signed-in user's active firm list (`GET /api/auth/firms`) and a membership-checked firm switch (`POST /api/auth/firms/switch`).
- The admin app already restores active firm display/configuration details and exposes a firm-switching API through its auth context.
- `SystemSettings` uses the tenant plugin, so company configuration is firm-scoped despite sharing one model collection.

## Confirmed onboarding gaps / constraints

- The existing `POST /api/auth/register` route creates a user and, when invoked by a firm-scoped user, associates that new user with the current firm. It does not create a new client firm.
- The same route rejects an email that already exists globally. There is no verified UI/API flow in the current route set for attaching an existing global user identity to an additional firm.
- Production first-admin registration is intentionally disabled and directs operators to a controlled bootstrap process.
- No public self-service firm-creation endpoint was identified in the current route tree.
- Therefore, do not expose public firm creation or infer platform-admin authority from an ordinary client administrator role. A platform-level provisioning authority and lifecycle must be explicitly designed and tested before enabling client firm creation.
- The login flow contains a non-production fallback that can create a "Default Firm" for a user without membership. Do not extend this fallback to production or use it as a production onboarding strategy.

## UX observations

- The application already has a useful shared UI foundation: `PageHeader`, `WorkspaceButton`, `WorkspacePrimitives` (including `MetricTile`, `Panel`, `EmptyState`, `WorkspaceLoading`, `WorkspaceError`, and `StatusPill`), `FormField`, `AppTextInput`, `ListToolbar`, `DataTable`, `ConfirmDialog`, and `AppModal`.
- The first dashboard refinement now reuses shared `MetricTile` and `QuickActionGrid` components rather than keeping separate dashboard-only KPI and shortcut implementations.
- Future screen work should extend and reuse these components before introducing new one-off equivalents.
- Navigation is generated from a central route registry and permission-filtered in the sidebar, which is a good foundation for consistent labels and role-aware visibility.
- The sidebar initially collapses every group; the active route expands its group, but the dashboard has no active group. A first-time user on the dashboard can therefore encounter a list of collapsed sections without an obvious starting point.
- The dashboard is feature-rich and contains many metrics, charts, and panels. It needs an audit of above-the-fold hierarchy, quick actions, and empty states before removing or rearranging business metrics.
- Login includes a large rotating brand/heritage panel. Any simplification should preserve the brand while making the credential form and recovery/help paths prominent.

## Data-preservation implications

- A new Firm must receive a new identity; existing Firm IDs must not be repurposed.
- Existing User and UserFirm records must not be rewritten as a side effect of onboarding another client.
- New memberships should be inserted explicitly and idempotently; deactivation/removal from one firm must not delete the global User or memberships in other firms.
- Existing tenant-scoped business data must remain under its current firm ID.
- Existing records with missing/null firm ownership require a separate read-only inventory and ownership decision. They must not be automatically attached to the first firm or to a newly onboarded client.
- Do not run database reset, seed, or bulk migration scripts as part of UX/onboarding work.

## Recommended implementation order

1. Add regression tests around existing login, firm listing, switching, and cross-tenant denial before changing those flows.
2. Improve first-run navigation and dashboard orientation without changing business data or API contracts.
3. Design a controlled platform provisioning boundary for creating a new Firm and its initial administrator; no public signup until that boundary is reviewed.
4. Add an invitation/membership workflow that can associate an existing user identity with another firm without changing their existing memberships or records.
5. Add a resumable firm setup checklist that writes only the current firm's configuration through existing tenant-scoped settings APIs.
6. Verify legacy firm, newly provisioned firm, and multi-firm user behavior together in automated tests.

## Out of scope without separate approval

- Production data migrations or tenant reassignment.
- Deleting or merging firms, users, memberships, or business records.
- Changing existing firm identifiers.
- Replacing the current tenant isolation plugin or authorization model.
- Public self-service signup, subscription/billing, or platform super-admin permissions before a threat model and operational ownership are agreed.
## Implementation progress on the UX branch

- The dashboard now uses shared `MetricTile`, `QuickActionGrid`, `Panel`, `PageHeader`, and `EmptyState` primitives for its main layout and first-run orientation.
- A first-run setup panel appears only when the core dashboard data collections are all empty. Its shortcuts are permission-aware for product access and user/role administration; customer and sales shortcuts use existing routes.
- Empty activity and healthy-stock states now use the shared `EmptyState` component, keeping dashboard messaging consistent with the rest of the app.
- Removed an unused dashboard financial-summary component and its styles rather than maintaining dead presentation code.
- The sidebar now opens the primary Sales group by default only when no saved navigation preference exists; saved preferences and active-route expansion remain intact.
- `FormField` now uses React Native's `StyleProp<ViewStyle>` rather than an untyped style prop.
- These are presentation-layer changes only. No firm creation, user invitation, membership mutation, or tenant data migration has been introduced.
- CI is being rerun against each branch head. The known admin dependency audit failure remains tracked separately from these UX changes.
- The login screen now explains that users who need access should contact their workspace administrator; it does not expose a public signup path.
- Sidebar preference restoration now accepts only known navigation-group keys with boolean values, ignoring malformed or stale stored entries.
- Customer and vendor screens now share a typed avatar-colour utility (`admin-crm/utils/avatar.ts`) instead of maintaining duplicate palette/hash implementations; focused regression tests are included in the frontend test runner.
