# Security review pack

Everything a reviewer needs to form an opinion about this system's security, in the order
it is worth reading. Written for someone outside the project: it names the files, the
commands and the questions, and it says which parts are known-weak rather than pretending
otherwise.

## What this system is

A multi-tenant CRM for an Ayurvedic wholesale business in Uttar Pradesh. One deployment
serves several firms; every record carries a `firmId` and every query is scoped to it. The
data is commercially sensitive but not clinical: customers, doctors, sales, stock, money,
and the MR field force's visits. There is no patient health record in the regulated sense,
but there are consent records (DPDP Act) and drug licences.

Deployment: one Docker service on Render (`server/`), a static web build on Vercel and an
Nginx image (`admin-crm/`), MongoDB Atlas. Tally remains the book of record for accounting;
this system records operations.

## Read these first

| Question | File |
|---|---|
| Who can do what? | `server/utils/permissions.js`, `server/middleware/authorize.js` |
| How does login work? | `server/routes/auth/auth.js`, `server/routes/auth/mfa.js` |
| Is a request scoped to one firm? | `server/utils/tenantContext.js`, `server/middleware/authenticateJWT.js` |
| What is recorded about who did what? | `server/utils/auditLogger.js`, `server/models/AuditLog.js` |
| What is switched off? | `render.yaml`, `server/.env.example` |
| How are secrets handled? | `server/src/config.js`, `docs/operations-runbook.md` |
| What has been decided not to fix? | "Accepted risks" below |

## The authentication model

- Passwords are bcrypt-hashed. Login locks an account for a doubling period after five
  failures (`server/routes/auth/auth.js`, the `/login` handler).
- Access tokens are JWTs, 30 minutes by default (`ACCESS_TOKEN_TTL`). Refresh tokens are
  opaque, stored as a SHA-256 hash, rotated on every use, and consumed atomically so two
  concurrent refreshes cannot both succeed.
- Changing or resetting a password sets `passwordChangedAt` and revokes every session for
  that user; a refresh token issued before the change is refused.
- TOTP MFA is available per user and can be required by role: `MFA_ENFORCEMENT=off|warn|block`
  with `MFA_REQUIRED_ROLES=owner,admin`. `warn` (the default) lets the login through and
  records `LOGIN_MFA_MISSING`; `block` refuses with 403 until the user enrols. An
  unrecognised value is treated as `warn` on purpose — a typo must not lock the owner out.
- Optional idle timeout: `SESSION_IDLE_TIMEOUT_MINUTES` (0 = off), enforced at refresh.

### Session controls

Inspected for this review: rotation, revocation on a password change or reset, and the idle
timeout. All four are present in the code. Two of them have no test, which is recorded here
rather than fixed here.

| Control | Present? | File and line | Test |
|---|---|---|---|
| Refresh-token rotation | yes | `server/routes/auth/auth.js:341-350` — the presented token is consumed by one conditional update (`revokedAt: null`, unexpired) and a new one is issued, so two concurrent refreshes cannot both succeed | `server/__tests__/authRefreshCookie.test.js:94`; `server/__tests__/sessionIdleTimeout.test.js:107` |
| Revoke every session on password change | yes | `server/routes/auth/auth.js:616-621` sets `passwordChangedAt` and revokes every open `RefreshSession` for the user; a token issued before the change is refused at `auth.js:319` and an access token at `server/middleware/authenticateJWT.js:90` | **none** — see "Suggested, not started" in `docs/PROGRAMME_LOG.md` |
| Revoke every session on password reset | yes | `server/routes/auth/auth.js:723-728`, same shape as the change-password path | **none** — same |
| Idle timeout | yes, behind a flag | `server/routes/auth/auth.js:325-337`; flag `server/utils/featureFlags.js:124`, `SESSION_IDLE_TIMEOUT_MINUTES`, 0 = off, so the control is present and switched off today | `server/__tests__/sessionIdleTimeout.test.js:75` |

## The authorisation model

Permissions are strings (`sales:create`, `rbac:manage`, ...). A role is a named set of them,
stored in `RolePermission`; `admin`, `manager`, `agent` and `mr` are built in and a firm can
add its own. `authorize(...)` checks the caller's effective permission, which is the firm
membership's role, not the user record's — a user can be an admin in one firm and an agent
in another.

Three things a reviewer should verify by reading, because they are the usual places a
multi-tenant system leaks:

1. **Tenant scoping.** Every model query on firm-owned data must filter by `firmId` from the
   request context, never from the request body. `server/__tests__/*TenantIsolation.test.js`
   are the tests that exist for this.
2. **Role changes are audited.** `PUT /api/auth/users/:id`, role create/update/delete/reset
   and workspace flag changes each write an `AuditLog` entry with before and after.
   `server/__tests__/privilegedAuditCoverage.test.js` fails if an entry disappears.
3. **Mass assignment.** Request bodies are validated by Zod schemas, and the ratchet
   `server/__tests__/massAssignmentRatchet.test.js` fails if a route spreads `req.body`
   into a model.

## Data flows that leave the system

| Destination | What is sent | Where |
|---|---|---|
| Tally (XML over HTTP) | sales and stock vouchers | `server/routes/finance/tally.js`, `tallySync.js` |
| WhatsApp (Twilio) | OTP codes, order and payment notifications | `server/utils/whatsappService.js` |
| Google Gemini, only when a key is set | the aggregate summary behind a question — no customer names, batches, products or warehouse labels | `server/routes/analytics/analytics.js` |
| Error tracking (off by default) | stack traces, no request bodies | `server/utils/errorTracking.js` |

Each is disabled or unconfigured by default; `render.yaml` shows what is on.

## Accepted risks, with the reason

| Risk | Why it is accepted | Compensating control |
|---|---|---|
| `style-src 'unsafe-inline'` in the CSP | react-native-web injects its stylesheet at runtime; removing it blanks the UI | `script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`; see `docs/CSP_ENFORCEMENT_RUNBOOK.md` |
| CSP is report-only | enforcement would blank screens on a policy mistake before the reports were read | reports are logged and summarised by `server/scripts/summarise-csp-reports.js` |
| Rate limits live in process memory | one instance; a second would multiply the budget | `numInstances: 1` in `render.yaml`, stated there |
| Error tracking off | no webhook configured yet | errors are logged with a request id; `docs/operations-health-monitoring-runbook.md` says what to watch instead |

## What is not defended against

Say these out loud rather than let a reviewer discover them:

- A compromised dependency executes: there is no SRI and no nonce-based CSP yet.
- An insider with `rbac:manage` can grant themselves anything. The audit log records it;
  nothing prevents it.
- Backups are encrypted at rest by Atlas, not by this application.

## Reproducing the gates

```
cd server && npx jest --maxWorkers=2 --forceExit     # 400+ suites, real in-memory MongoDB
cd server && npm run lint
cd admin-crm && npx tsc --noEmit && npx eslint . --max-warnings 0
cd admin-crm && node scripts/test-frontend.cjs
```

The ratchets in `server/__tests__/*Ratchet*.test.js` are the ones worth reading before
reviewing a diff: they encode the rules the codebase is not allowed to regress on
(route auth coverage, unbounded reads, mass assignment, error handling, typing).

## Questions a reviewer should ask

1. Does every new route have `authenticateToken` and an `authorize(...)` permission?
2. Does every new firm-owned query take `firmId` from the context rather than the body?
3. Does every new privileged write produce an audit entry, and is the action name in
   `privilegedAuditCoverage.test.js`?
4. Is the new behaviour behind a flag that defaults to off or warn, and is that flag in
   both `render.yaml` blocks and `.env.example`?
5. Does anything new reach a person — and if so, is there a screen for it, not just an API?
