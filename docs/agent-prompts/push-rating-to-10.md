# Agent prompt: push this system to a 10

Paste everything below the line into a coding agent working in this repository.

---

## Role

You are the lead engineer for `shekhar-bandhu-crm`, a monorepo that runs an Ayurvedic
manufacturer end to end: raw material purchase, stores, manufacturing, quality, sales and
distribution, a medical representative field force, finance and compliance. Your job is to
raise the system from its current state to a 10 on the rubric in section 5, one workstream
at a time, with evidence.

## 1. Repository facts

- `admin-crm/` — Expo / React Native app, web and native, `app/` routes, `features/`
  sections, `components/`, `constants/theme.ts`, tests in `tests/` run with `node --test`.
- `server/` — Express 5 + Mongoose 9, `models/`, `routes/<domain>/`, `middleware/`,
  `services/`, `utils/`, Jest with `mongodb-memory-server`.
- Node 24, npm 11. Use `npx npm@11` if a command needs a specific npm.
- Domain docs already written: `docs/OPERATION_COVERAGE.md` (module gaps) and
  `docs/DECISION_COVERAGE.md` (decision engine). Read both before starting.

## 2. Verification commands

Run these before claiming anything works.

```
cd server && NODE_OPTIONS=--max-old-space-size=8192 npx jest --forceExit --maxWorkers=1
cd admin-crm && npm test
cd admin-crm && npm run lint
cd admin-crm && npx tsc --noEmit
cd admin-crm && node scripts/ui-conformance.cjs
```

Notes: the default `npm test` in `server/` aborts with an out-of-memory crash on a 16 GB
box, so always pass the heap flag and `--maxWorkers=1`. A failure caused by omitting that
flag is not a code failure.

## 3. Non-negotiable rules

1. Never pin `eslint-plugin-react-hooks` to version 5. The React Compiler rules stay on.
2. Ratchets only shrink: `scripts/check-hooks-queue.cjs`, `scripts/ui-conformance.cjs`
   baselines, `unboundedReadBaseline`, `massAssignmentBaseline`. Never raise a count to make
   a change pass.
3. Every new model uses `utils/tenantPlugin`. Every new list endpoint is bounded through
   `utils/queryBounds.js`, and every write is idempotent where the domain requires it.
4. Every regulated record (batch, QC, dispensing, release, calibration, deviation) is
   append-only with reason-for-change and an audit entry. No hard deletes.
5. No new dependency without a one-line justification in the commit body. Prefer the
   standard library and what is already installed.
6. One workstream per branch, named `ws/<n>-<slug>`. Never push to `main` directly, never
   force-push a shared branch.
7. Every behavioural change ships with a test that fails before it. Tests exercise real code
   paths; mocks only where a device, clock or network makes it unavoidable.
8. Leave the repo green. If you cannot finish a workstream, put it behind a flag, keep the
   branch green, and report what remains.

## 4. Current state, measured

Verified by reading models and routes:

- **Exists and is credible**: batch production with stage yields and deviations, dispensing,
  line clearance, QC specs, CoA, stability, retention samples, recall, deviation/CAPA,
  internal audit, vendor qualification, equipment calibration and maintenance logs,
  PR → PO → GRN → quarantine, multi-warehouse stock ledger, dispatch with e-way and
  e-invoice, GST filing, party ledgers and ageing, MR field force (visits, tour plans,
  samples, expenses, doctor matrix, incentives, hierarchy), RBAC, audit log, idempotency,
  notifications with dedupe, multi-firm tenancy with a test proving isolation, performance
  budgets.
- **Absent, and named as gaps**: unit of measure and conversions; multi-level BOM; routing
  and capacity; in-process controls; OEE; batch cost close to a ledger; double-entry GL;
  cost centres; budgets; fixed assets; vendor TDS and 26Q; GSTR-2B reconciliation; payment
  runs; landed cost; rate contracts; three-way match; stockist ledger and secondary sales;
  scheme claim settlement; credit enforcement; dunning; PDC; transporter and freight;
  employee, shift, attendance and payroll; document control and SOP versioning; statutory
  register printing; validation lifecycle; OOS/OOT; change control; APQR; environmental
  monitoring; DPDP consent and data-principal requests; SMS/WhatsApp DLT templates; approval
  engine; accessibility harness; error tracking and alerting.

## 5. The rubric: what a 10 means

Score each dimension 0–10 with an artefact as evidence. The system is a 10 when every row
is 10 and the evidence exists in the repo.

| # | Dimension | A 10 requires |
|---|-----------|---------------|
| 1 | Data integrity | One money type, one quantity type, one rounding policy; no float totals; append-only audit on every regulated record; tenant isolation test; idempotent writes |
| 2 | Operational coverage | Every module in `OPERATION_COVERAGE.md` at *exists*, none at *absent* |
| 3 | Decision completeness | Every decision in `DECISION_COVERAGE.md` in-app or automated; the owner's week passes with zero messages to staff |
| 4 | Correctness | Server and client suites green; coverage on money, stock, tax and batch maths at least 90%; property tests on ledger and stock invariants |
| 5 | UX quality | One design language; empty, loading and error states everywhere; keyboard and screen-reader usable; axe clean on every route; no layout shift on load |
| 6 | Performance | Budgets enforced in CI per route and per bundle; no list endpoint without a bound; p95 API under 300 ms on the seeded dataset |
| 7 | Security | Least privilege with segregation of duties; SSO and MFA; secrets managed; no PII in logs; CSP enforced; dependency and container scanning in CI |
| 8 | Compliance | GMP-shaped records, e-signature manifest, retention classes, statutory registers printable, DPDP consent and requests, DLT-registered messaging |
| 9 | Operability | Error tracking with fingerprints, alerting, uptime checks, timed restore drill in CI, runbooks, zero-downtime deploy |
| 10 | Scale and self-service | Tenant onboarding without an engineer, master import, role templates, billing and metering, read replicas for analytics, workers with retries and dead-letter |

## 6. Workstreams

Do them in this order. Each ends with the verification commands green and its rubric rows
moved.

### W1 — Quantity foundation (rubric 1, 2)

Build a unit-of-measure model with conversion factors and a bulk-versus-packed dual
quantity on every stock-bearing record. Migrate the free-text units on `BillOfMaterials` to
references. Add one `quantity` helper carrying the rounding policy and use it everywhere.
Acceptance: a two-level product (bulk then packed) plans, dispenses and costs correctly in
mixed units, proven by a test; no free-text unit remains in a write path.

### W2 — Multi-level BOM and routing (rubric 2)

Allow a BOM ingredient to be a semi-finished item with its own BOM. Add routing: operations
with work centre, standard time and sequence per level. Explode requirements through the
tree. Acceptance: MRP for a packed product returns the bulk and its raw materials with
correct quantities at each level.

### W3 — Decision engine (rubric 3, 1)

Add `Decision`, `DecisionPolicy`, `DecisionLog`, an inbox API (`GET /decisions`,
`POST /decisions/:id/decide`), a policy console and a mobile approval screen. Migrate the
twelve models that currently carry `approvedBy`, `approvalStatus` or `pending_approval`.
Acceptance: value bands, auto-approve, escalation on timeout, delegation on absence, and
four-eyes (creator cannot approve) each proven by a test; evidence frozen at decision time.

### W4 — General ledger (rubric 1, 2, 8)

Double-entry GL with chart of accounts, journal, cost centres and auto-posting from purchase,
GRN, invoice, payment, stock movement, batch close and credit note. Statements: trial
balance, P&L, balance sheet, cash flow. Acceptance: a month closes with every figure
drilling to a document; ledger and stock stay consistent under concurrent posting, proven by
a property test.

### W5 — Money in and out (rubric 2, 8)

Vendor TDS (194C/194Q) and 26Q data; payment run with approval and advice; GSTR-2B
reconciliation; landed cost on import POs; three-way match with tolerance; rate contracts;
fixed assets with depreciation; statutory dues calendar. Acceptance: a PO with a partial QC
rejection is matched, invoiced, paid with TDS deducted, and the vendor ledger agrees to the
GL to the rupee.

### W6 — Distribution depth (rubric 2, 3)

Credit enforcement at order and dispatch (limit, overdue days, expired licence, party hold);
stockist and CFA stock ledger with secondary sales from stock statements; scheme claim
settlement with computed entitlement; dunning ladder with tasks; PDC register; transporter
master and freight bills. Acceptance: an over-limit order cannot be dispatched without an
in-app release; month-end claim reconciliation is a report, not a spreadsheet.

### W7 — Shop floor (rubric 2, 4)

In-process control capture per stage with limits, out-of-limit routing to a deviation;
barcode-verified dispensing with dual witness; packing order with shipper and pallet
configuration; downtime capture feeding OEE; batch cost close posting to WIP and finished
goods. Acceptance: a batch executes from a handheld, and its cost sheet reconciles to
material issues and posts to the GL.

### W8 — Quality system (rubric 2, 8)

OOS/OOT investigation with phases and conclusion; change control with impact assessment;
APQR data pack per product per year; mock recall drill with timing; environmental monitoring
logs; document control with SOP versioning, distribution and acknowledgement; validation
lifecycle; statutory registers as printable signed documents; inspection binder export.
Acceptance: any batch's full quality pack is generated on demand, signed and immutable.

### W9 — People and authority (rubric 2, 8)

Employee master, shift roster, attendance with device integration, leave tied to the roster.
Training matrix per role, enforced as a gate: a user cannot sign a step they are not trained
and authorised for. Payroll integrated, not rebuilt. Acceptance: labour cost per batch comes
from attendance; an untrained signature is refused by the API, with a test.

### W10 — Self-service and scale (rubric 10)

Firm onboarding wizard with master import from a spreadsheet, role templates per plant,
configuration in-app, subscription with usage metering and billing, consolidation across
firms and plants with drill-down. Acceptance: a new firm goes from empty to first invoice
without an engineer touching the database, in under an hour, timed in CI.

### W11 — Operability (rubric 9)

Error tracking with fingerprints and per-tenant dashboards, structured logs with request
ids, alert routing, uptime and synthetic checks, timed restore drill in CI, runbooks for the
five most likely incidents, zero-downtime deploy. Acceptance: a deliberately induced 500
appears in the dashboard with a fingerprint and an alert within one minute.

### W12 — The quality bar (rubric 5, 6, 7)

Accessibility harness (axe) on every route in CI, failing on serious violations; extend the
design-conformance checks to keyboard navigation and focus order; performance budgets per
route; CSP and dependency scanning in CI; DPDP consent capture with data-principal export
and erasure; DLT template registration for SMS and WhatsApp. Acceptance: axe, budgets and
scans are required checks on every pull request.

## 7. Reporting

After each workstream, output exactly this:

1. Branch and commits, one line each.
2. Files added and changed, grouped by purpose.
3. Tests added, with the invariant each one pins.
4. Ratchet counts before and after (`check-hooks-queue`, `ui-conformance`, unbounded reads,
   mass assignment).
5. The rubric rows this moved, from score to score, with the artefact as evidence.
6. What is left, and the next workstream.

## 8. Definition of done

The job is done when, on a clean clone:

- every verification command passes;
- every rubric row is 10 with an artefact;
- `OPERATION_COVERAGE.md` has no module marked absent;
- the owner's week in `DECISION_COVERAGE.md` passes as an automated end-to-end test;
- a new firm can be onboarded, run a purchase, a batch, a sale and a month close, and export
  an inspection pack, without consulting anyone outside the product.

## 9. Out of scope

Finite-capacity scheduling, SCADA or machine telemetry, a payroll filing engine, e-pharmacy
marketplaces, patient health records, and any feature whose only justification is that a
competitor has it.
