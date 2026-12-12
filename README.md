# Shekhar Bandhu CRM

A multi-tenant ERP for a pharmaceutical distributor: sales, purchase, inventory,
manufacturing, GST and TCS/TDS, a field-force CRM, and a customer portal.

Two packages:

| Path | What it is | Runs on |
|---|---|---|
| `server/` | Express 5 + Mongoose 9 API, MongoDB Atlas, JWT auth | Render (Docker) |
| `admin-crm/` | Expo / React Native Web client, Expo Router | Vercel (static export) |

## Running it locally

Requirements: Node 24, npm, MongoDB (local or Atlas), and Python 3 for the web
font build step.

```bash
# API
cd server
cp .env.example .env      # fill in MONGODB_URI and JWT_SECRET at minimum
npm install
npm run dev               # http://localhost:5000

# Client
cd admin-crm
npm install
npm run web               # http://localhost:8081
```

The client reads its API base URL from `EXPO_PUBLIC_API_URL`. Point it at
`http://localhost:5000` for local work.

## Tests

```bash
cd server    && npm test          # jest, 317 suites
cd admin-crm && npm run typecheck && npm test
```

`admin-crm` tests run on `node:test` through `scripts/test-frontend.cjs`; they
cover the pure logic (print escaping, formatting, conformance rules) rather than
rendering.

## Deploy

`render.yaml` defines the API service. The deploy is gated: `preDeployCommand`
runs `migrate:production && verify:indexes` and fails the release if either
does. Rate limiting uses an in-process store, so the service is pinned to one
instance.

Before the first production deploy, run:

```bash
cd server
npm run preflight:production     # checks config, integrations and indexes
npm run bootstrap:admin          # creates the first admin, needs BOOTSTRAP_ADMIN_CONFIRM
```

Business dates are Indian dates: `TZ=Asia/Kolkata` is set in the Dockerfile and
in `render.yaml`, and `server/utils/istDate.js` owns the financial-year
calculation so it does not depend on the host clock.

## Where things live

| Concern | File |
|---|---|
| Financial year, ageing, day buckets | `server/utils/istDate.js` |
| Error responses | `server/utils/httpErrors.js` |
| Logging | `server/utils/logger.js` |
| Print documents | `admin-crm/utils/printHtmlSecurity` |
| Theme and colours | `admin-crm/utils/themeContext.tsx`, `admin-crm/constants/theme.ts` |
| Environment variables | `server/.env.example` |

## Ratchets

The repository has grown guards that fail the build when a fixed problem comes
back. Each one names the reason in its header comment.

| Guard | Prevents |
|---|---|
| `__tests__/massAssignmentRatchet.test.js` | a new `req.body` written straight to a model |
| `__tests__/errorHandlerRatchet.test.js` | a new `err.message` sent as a 400, or `console` in routes |
| `__tests__/financialYearOwnership.test.js` | financial-year maths outside `istDate.js` |
| `__tests__/envDocumentation.test.js` | a variable the server reads but `.env.example` omits |
| `scripts/ui-conformance.cjs` | unescaped print HTML, literal colours, off-scale spacing |
| `scripts/any-baseline.cjs` | new `any` in the client |

## Known gaps

`docs/PRODUCTION_READINESS_CHECKLIST.md` lists every outstanding item with the
measurement that found it. The largest are 179 unbounded collection reads, 95
handlers that still answer `err.message` as a 400, and twenty files over 600
lines.
