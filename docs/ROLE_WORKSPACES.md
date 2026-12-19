# Role Workspaces

Three role-specific workspaces on one Expo codebase: the existing office shell, a
phone-first MR workspace, a shared-tablet factory workspace, and an accounts
(desktop-first) profile of the office shell.

## Concepts

| Layer | Where it lives | Meaning |
| --- | --- | --- |
| Role | `UserFirm.role`, `RolePermission.role` | What a person may do (permissions). |
| Workspace profile | `RolePermission.workspaceProfile` | Which shell that role lands in: `office`, `mr`, `factory`, `accounts`. |
| Firm flag | `Firm.settings.workspaces.enabled` | Single switch that turns workspaces on for one firm. Off by default. |

`office` is the default and the fallback. While the flag is off, every caller
resolves to `office`, so navigation, guards and API responses are unchanged.

## Server contract

- `GET /api/auth/me`, `POST /api/auth/login`, `POST /api/auth/mfa/verify` and
  `GET /api/rbac/my-permissions` return `workspaceProfile` and `workspacesEnabled`.
- `GET /api/rbac/workspaces` — current flag state and the allowed profile list.
- `PUT /api/rbac/workspaces` — `{ enabled, reason }`, requires `rbac:manage`,
  audited as `WORKSPACES_FLAG_CHANGED`.
- `PUT /api/rbac/workspace-profile/:role` — `{ workspaceProfile, reason }`,
  requires `rbac:manage`, audited as `RBAC_WORKSPACE_PROFILE_CHANGED` with the
  previous and new value.
- Both writes are idempotent (`Idempotency-Key`) and reject an unknown profile
  with 400 before anything is stored.
- `resolveWorkspaceProfile({ firmId, role })` in `utils/workspaceProfiles.js` is
  the single resolution point: flag off → `office`; unknown role or an invalid
  stored value → `office`.

## Permission map

Bundles are seeded by `server/scripts/seed-workspace-roles.js` (dry-run by
default, `--apply` to write, idempotent per firm). The owner approves the table
before applying.

| Role | Profile | Permissions | Deliberately absent |
| --- | --- | --- | --- |
| `accountant` | `accounts` | invoice/payment view, payment create, reports, inventory view, product/customer/vendor view, orders, quotations, sales returns, challans, dispatch, stock movements, pricing view | manufacturing, QC, RBAC, user management, cash |
| `factory_worker` | `factory` | manufacturing view + complete, inventory view, product view, quality view, stock movements | prices, pricing, invoices, payments, reports, cash, `inventory:viewValue` |

Cash is not a role permission at all. `canAccessCash` is a per-user flag carried in the
token, so no bundle can grant it and no bundle needs to withhold it. Cost data is stripped server-side for roles without
`inventory:viewValue` (`utils/valueVisibility.js`), including the manufacturing
batch list.

## Client contract

- `utils/workspaceProfile.ts` — pure helpers: `normalizeWorkspaceProfile`,
  `resolveHomePath`, `isRouteAllowedForProfile`, `shouldRedirectToHome`,
  `navigationForProfile`.
- `utils/useWorkspaceProfile.ts` — resolves the profile from the session and
  degrades to `office` when the flag is off.
- `constants/routes.ts` — every route may declare `profiles`. Omitted means
  office-only. Office always matches, so the registry stays backwards compatible.
- `app/_layout.tsx` — redirects MR/factory users to their home and hides the
  office sidebar, header and mobile tab bar on workspace routes.
- `app/mr/_layout.tsx`, `app/factory/_layout.tsx` — self-contained tab shells
  that re-check profile and permission before rendering.
- `components/WorkspaceProfilePanel.tsx` — RBAC → Workspaces tab: the firm flag
  and a per-role profile picker, both requiring a reason.

### Route profiles today

| Profile | Routes |
| --- | --- |
| `accounts` | `/`, `/payments`, `/ageing`, `/credit-notes`, `/gst-returns`, `/reports`, `/invoices/sale`, `/invoices/purchase`, `/sales-returns`, `/orders`, `/quotations`, `/parties/customers`, `/parties/vendors`, `/inventories`, `/products`, `/inventory-reconciliation`, `/stockmovements`, `/approval-centre` |
| `mr` | `/mr`, `/mr/doctors`, `/mr-my-day`, `/doctors` |
| `factory` | `/factory`, `/factory/scan` |
| shared | `/profile` |

## Adding a route or a workspace

1. Add the route to `APP_ROUTES` with `permission` and, if it is not office-only,
   `profiles`.
2. Guard the screen with the matching permission (`usePermission().can(...)`).
3. For a new profile, extend `WORKSPACE_PROFILES` and `WORKSPACE_HOME`, add a
   layout under `app/<profile>/`, register it in `app/_layout.tsx`, and add the
   profile to `RolePermission`'s enum and the zod schema.
4. Add cases to `tests/workspaceProfile.test.cjs` and
   `server/__tests__/workspaceProfiles.test.js`.
5. Keep the server authoritative: hiding a control is never authorization.

## Rollout checklist

- [x] Flag defaults off; flag-off behaviour is byte-identical.
- [x] Login, MFA and `/me` carry `workspaceProfile` and `workspacesEnabled`.
- [x] Route registry supports `profiles`; office remains unrestricted.
- [x] MR and factory layouts redirect wrong profiles and check permissions.
- [x] RBAC admin UI for the flag and role → profile mapping, with reasons.
- [x] Audit events for both admin writes.
- [x] Server tests: 10 (profiles, flag, tenant isolation, audit, validation).
- [x] Client tests: 13 (normalisation, guards, redirects, navigation, registry).
- [ ] Row-level scoping for MR (`mrId`) and factory (`assignedTo`) reads.
- [ ] MR visit/attendance/sample screens and factory stage-completion actions.
- [ ] Accountant ageing/statement drilldowns beyond the existing finance screens.

The unchecked items are deliberate: they need per-row data scoping and approval
changes that must land with their own migrations and tests. Shipping the shells
without that scoping would widen what MR and factory roles can read, which
contradicts the least-privilege requirement in this program.

## Verification

```
cd server && npx jest __tests__/workspaceProfiles.test.js __tests__/valueVisibility.test.js
cd admin-crm && npx tsc --noEmit && npm test
```
