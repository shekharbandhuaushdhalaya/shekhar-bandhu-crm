# Decision coverage

The goal this document works towards: the owner or admin makes every decision inside the
product, at any scale, without phoning anyone. No WhatsApp approvals, no "ask the plant
head", no spreadsheet reconciliation before a choice can be made.

Two things follow from that goal, and they are different problems:

1. **Decision completeness** — every decision a company makes has a home in the product,
   with the evidence needed to make it, the authority to make it, and a record that it was
   made.
2. **Self-service at scale** — the product can be sold, onboarded, configured and operated
   without a person from the vendor or the customer's staff being in the loop.

Neither is achieved by adding screens. It is achieved by one decision engine used
everywhere, plus policy configuration instead of code.

---

## 1. What cannot be removed

Being honest about the boundary matters more than the promise.

- **A qualified person must sign a batch release.** GMP requires a named competent person
  to release. The system can put the evidence, the checklist and the signature in front of
  them in thirty seconds, but it cannot remove the signature.
- **Statutory audits and inspections involve a human counterpart.** The product's job is to
  make the pack producible on demand, not to replace the auditor.
- **Physical acts stay physical.** Weighing, sampling, cleaning, driving. The product
  removes the *decisions and the paperwork* around them.

Everything else — approvals, allocations, pricing exceptions, credit holds, purchase
decisions, hiring, scheduling, claim settlement, payments — can and should move in-app.

---

## 2. Where the codebase stands

Approval state is currently a field on each document: `approvedBy`, `approvalStatus`,
`pending_approval` appear on twelve or more models (purchase orders, requisitions, stock
transfers, production plans, MR leave, MR expense, MR tour plans, CoA, supplier returns,
payments, commission rules, orders). Consequences:

- No single place to see what is waiting on you
- No threshold logic: a ₹5,000 expense and a ₹50 lakh PO take the same path
- No delegation when someone is on leave
- No escalation when an approval sits for three days
- No policy: who may approve what, at which value, for which plant
- No evidence bundle attached to the decision

`Notification` already has a `dedupeKey` and per-user read state, which is the right
foundation for a decision inbox. `AuditLog` records action, before/after and reason, which
is the right foundation for decision evidence.

---

## 3. The engine

One model set, used by every module.

**Decision**
- `type` — purchase_order, expense, credit_release, batch_release, claim_settlement, …
- `subject` — model and id of the document being decided
- `policyId` — which rules applied
- `steps[]` — ordered approvers with role, user, due date, status
- `outcome` — approved, rejected, returned for change, auto-approved, expired
- `evidence` — snapshot of the values the decision was made on (amounts, stock position,
  variance, deviation history) frozen at decision time
- `signature` — user, meaning ("approved as plant head"), timestamp, hash of evidence

**DecisionPolicy** (configured by the owner, no code)
- subject type, value bands, plant or firm scope
- who approves at each band, and whether it is any-of or all-of
- auto-approve rules: below threshold, within tolerance, party in good standing, stock
  available, no open deviation
- escalation: after N hours, to role X
- delegation: when the approver is absent
- four-eyes rules: creator cannot be approver

**DecisionLog** — append-only, exported for audit, never deleted.

API: `GET /decisions?assignee=me`, `POST /decisions/:id/decide`, policy CRUD, and a
`decisions` collection on every document so a record can be asked "who approved this and
on what evidence".

UI: one inbox, grouped by urgency, with the document rendered beside the evidence. Mobile
approval with biometric confirmation. This single screen replaces every "please approve"
message.

---

## 4. Decision inventory

Every decision the business makes today, and how it should be handled. `Auto` means the
policy can decide without a person; `In-app` means a person decides in the product; `Sign`
means a regulated signature is required.

### Procurement
| Decision | Today | Target |
|---|---|---|
| Raise a requisition | verbal / WhatsApp | In-app, auto-routed by value |
| Choose a vendor | phone call, memory | In-app comparison of quotes, rate contract, scorecard |
| Approve a PO | phone | In-app; auto under threshold with contracted vendor |
| Accept a short or damaged delivery | stores discretion | In-app with GRN evidence, auto-credit note draft |
| Release a QC-rejected lot for rework or return | QC + owner call | In-app with deviation link |
| Approve a vendor invoice variance | accounts argue with vendor | In-app within tolerance, auto; outside, escalation |
| Schedule a payment | manual list | Auto payment run from due dates, in-app approval above limit |
| Deduct TDS | accountant's memory | Opt-in per firm (`tdsTcsEnabled`, off by default). The section on the vendor master decides 194C, 194J or 194Q; posting a run withholds the year's tax less what is already withheld, and the ledger splits it between the vendor's account and `tds_payable`. `GET /api/finance/vendor-tds` reports the year's liability against what was withheld. The 26Q file is still manual |

### Stores
| Decision | Today | Target |
|---|---|---|
| Which batch to issue | storekeeper's choice | Auto FEFO, override requires reason |
| Accept a stock variance | owner sign-off on paper | In-app with count sheet, auto under tolerance |
| Write off damage or expiry | verbal | In-app with photo and reason code |
| Transfer between plants | phone | In-app with in-transit tracking |

### Production
| Decision | Today | Target |
|---|---|---|
| What to produce this month | owner's judgement | Plan generated from forecast and stock, in-app approval |
| Release a batch order to the floor | verbal | In-app with material availability check |
| Handle a yield shortfall | supervisor decides | Auto deviation raised, in-app disposition |
| Rework or discard | owner | In-app with cost impact shown |
| Close a batch | accounts later | Auto cost close, in-app exception only |

### Quality
| Decision | Today | Target |
|---|---|---|
| Release a batch to market | QA on paper | **Sign** — in-app, evidence pack attached |
| Investigate an OOS result | email thread | In-app investigation workflow with SLA |
| Accept a deviation | verbal | In-app with CAPA and effectiveness check |
| Approve a change | meetings | In-app change control with impact assessment |
| Recall a batch | panic | In-app trace, auto customer list, auto communication drafts |

### Sales and credit
| Decision | Today | Target |
|---|---|---|
| Accept an order above credit limit | phone to owner | Auto block, in-app release with reason |
| Approve a price or discount exception | WhatsApp | In-app with margin impact shown |
| Approve a sales return | sales head | In-app with batch and expiry evidence |
| Settle a stockist scheme claim | Excel | In-app with computed entitlement, auto within tolerance |
| Write off a bad debt | owner | In-app with ageing evidence |

### Collections
| Decision | Today | Target |
|---|---|---|
| Whom to chase today | memory | Auto dunning ladder, in-app exception |
| Accept a payment promise | verbal | In-app, auto follow-up task |
| Hold supply to an overdue party | phone | Auto hold rule, in-app override |

### Field force
| Decision | Today | Target |
|---|---|---|
| Approve a tour programme | WhatsApp | In-app, auto if within coverage rules |
| Approve an expense claim | manager's inbox | In-app, auto under policy limit |
| Approve leave | phone | In-app, auto against roster |
| Approve a doctor or chemist addition | email | In-app with duplicate and licence check |
| Pay an incentive | spreadsheet | Auto calculation, in-app approval, ledger posting |
| Sanction a sample exception | verbal | In-app with stock and cost shown |

### Finance
| Decision | Today | Target |
|---|---|---|
| Post a journal | accountant | In-app with maker-checker |
| Reconcile a bank line | monthly slog | Auto-match, in-app exception only |
| File GST | consultant | Auto draft return, in-app review and file |
| Close the month | manual | Checklist in-app, auto checks, in-app sign-off |
| Approve a budget | annual meeting | In-app with variance tracking |

### People
| Decision | Today | Target |
|---|---|---|
| Approve a hire | conversation | In-app requisition and approval |
| Approve overtime | verbal | Auto against roster and budget |
| Confirm a training | register | In-app, auto expiry reminders |

### Compliance
| Decision | Today | Target |
|---|---|---|
| Renew a licence | calendar reminder | Auto alert 90/60/30 days, in-app action |
| Release a document version | email | In-app with distribution and acknowledgement |
| Accept an audit observation | meeting | In-app with CAPA owner and due date |

That is roughly sixty decisions. Two thirds of them are automatable under policy; the rest
need a person, but the person can be anyone the owner nominates, from anywhere, in one
screen.

---

## 5. The automation ladder

Move each decision up one rung at a time, and only when the data supports it.

1. **Manual** — the decision happens outside the product.
2. **In-app** — a person decides in the product, evidence attached.
3. **Policy auto-approve** — within configured bands, the product decides and tells the
   owner afterwards.
4. **Rules automation** — the product acts and only reports exceptions (FEFO, dunning,
   payment runs, reorder).
5. **Exception-only** — the owner's home screen shows nothing but the unusual.

The target operating mode is rung 5: an owner opens the app and sees "three things need
you", not forty screens. Every rung change is a policy edit, not a release.

---

## 6. Self-service at any scale

Scale here means: more plants, more firms, more users, more volume — without more people
from the vendor, and without the owner becoming a systems administrator.

- **Self-service onboarding**: create firm, import masters from a spreadsheet, pick a
  template by business type, go live. No engineer in the loop.
- **Configuration over code**: numbering, approval bands, tax settings, document templates,
  print layouts, scheme rules — all editable in-app.
- **Role templates**: owner, plant head, QC, stores, accounts, MR, area manager, auditor —
  applied per plant, adjustable without support.
- **Plans and billing**: subscription per plant and per user, usage metering, invoices,
  dunning, self-serve upgrade. The product sells itself at the low end.
- **In-product guidance**: contextual help, validation that explains the fix, checklists
  per role, a knowledge base, and a support thread attached to the record in question.
- **Consolidation**: group view across firms and plants, with drill-down to the plant that
  caused a number to move.
- **No per-customer code**: one deployment, tenant key on every record (already true),
  feature flags per plan.

---

## 7. Hosting and scale architecture

- Multi-tenant from day one: shared schema with `firmId` (already enforced by the tenant
  plugin and proven by a test), with a path to per-tenant database for large customers.
- Stateless API behind a load balancer; background workers for reports, dunning, MRP,
  reminders, exports; a queue with retries and dead-letter handling.
- Read replicas for analytics so reporting never slows the plant.
- Object storage for documents and photos, signed URLs, retention policy.
- Backups: nightly full, point-in-time recovery, a restore drill that runs in CI and is
  timed.
- Observability: structured logs with request ids, error tracking with fingerprints, uptime
  and synthetic checks, per-tenant error dashboards, alert routing to the on-call owner.
- Security: SSO, MFA, least privilege, secret manager, CSP, rate limits, audit export,
  data residency in India, DPDP consent and data-principal request handling.
- Accessibility and performance budgets enforced in CI, so quality does not drift as the
  team grows.

---

## 8. Build order

1. **Decision engine** (Decision, DecisionPolicy, DecisionLog, inbox API, inbox UI, mobile
   approval). Migrate the twelve existing approval fields onto it. Nothing else on this
   page is possible without it.

   *Step 3g, done:* the disposal workflow closes the loop. `POST /api/decisions/:id/dispose`
   carries out an approved `stock_disposal` through `services/stockDisposal.js`: the lot, the
   ledger row and the decision's `execution` block are written in one transaction, the movement
   is referenced as `DISPOSAL:<decisionId>`, and the decision log gets an `executed` entry.
   Refused: pending or auto-approved decisions (a ceiling does not approve a write-off), a
   second execution, another decision type, a lot that has gone, and more boxes than the lot
   holds. Admin-crm `app/approval-centre/write-offs.tsx` lists both halves — waiting, and
   approved-but-still-on-the-books.

   *Step 3f, done:* auto-approve is auditable. The auto-approved signature now hashes the real
   decision id, the log names the policy, the ceiling and the approvers it skipped, settled
   decisions are visible to anyone with `decision:view`, and
   `GET /api/decisions/auto-approved/summary` reports what crossed a ceiling in a window.

   *Step 3e, done:* reconciliation on a schedule. The read-only drift report now runs nightly
   per firm, every pass is recorded in `ReconciliationRun`, and drift raises one
   `reconciliation` decision naming the counts and a sample of the discrepancies. History at
   `GET /api/inventory/reconciliation/runs`, on demand at `POST /run`.

   *Step 3d, done:* payment run. Vendor bills falling due inside a horizon are batched by
   vendor into one `payment_run` decision, so a run is approved before it is late and the
   policy bands price the approval by the size of the run.

   *Step 3c, done:* reorder. Materials and products at or under their own reorder point raise a
   `reorder` decision with the shortfall and a suggested order quantity. Stock is read from the
   lots, which also fixed the low-stock alert and the reorder endpoint — both compared a legacy
   aggregate against a field that does not exist on `Product`.

   *Step 3b, done:* dunning. Overdue sale invoices past a grace period raise a `dunning`
   decision in the same ageing bands as the report, and an invoice that moves into a worse
   band is asked about again. Rules now carry their own config schema, so adding a rule does
   not widen a shared one.

   *Step 3a, done:* rules automation starts with the expiry watch — lots inside the warning
   window raise a `stock_disposal` request instead of a notification nobody owns. Rules live in
   `AutomationRule`, run daily per firm through the job queue, and can be run by hand.

   *Step 2, done:* the policy console's server contract. Bands must meet end to end with an
   open top, approver roles must exist, one policy may be active per subject, delegations are
   accepted and honoured, and `GET /policies/effective` answers what a policy would do with an
   amount before anyone relies on it.

   *Step 1d, done:* purchase orders go through the engine too. Creating one raises the
   request, so a draft is what the queue already shows; approving from the order screen or
   the inbox settles both, and a rejection cancels the order because the workflow has no
   rejection state. Vendor qualification stays in the route: it is a domain rule, not a
   question of who may approve.

   *Step 1c, done:* supplier returns go through the engine too. The return and its decision
   are created in one transaction, reviewing from either screen settles both, and the queue
   lists a migrated return once. Their bands are role-based only: a return carries a quantity
   but no price, because the credit note is raised afterwards.

   *Step 1b, done:* purchase requisitions now go through the engine. Submitting raises a
   `purchase_requisition` decision carrying the estimate; approving in the requisition
   screen and approving in the inbox both write the decision, and the outcome is mirrored
   onto the requisition so the paperwork and the authority cannot disagree. The queue lists
   a migrated requisition once, as its decision.

   *Step 1a, done:* the engine's own write path is now safe to migrate onto. `decide()`
   was read-then-save, so two approvers pressing Approve together both succeeded and both
   wrote a signature; it is one conditional update guarded on the state it read, and the
   loser gets a 409. A policy that cannot be resolved no longer switches the four-eyes
   rule off, and the inbox API returns the service's 403/404/409 instead of a 500.
2. **Policy console** — the owner edits bands, approvers, escalation and delegation.
3. **Rules automation** — FEFO, dunning, payment run, reorder, auto-approve bands.
4. **Exception dashboard** — the owner's home screen, driven by the same engine.
5. **Self-service onboarding** — firm creation, master import, role templates, plan
   selection.
6. **Billing and metering** — subscription, usage, invoices.
7. **Observability and DR** — error tracking, alerting, restore drill in CI.

Dependencies: the exception dashboard needs the engine and the automation. Billing needs
onboarding. Scale work needs observability before the first hundred tenants, not after.

---

## 9. Acceptance test: the owner's week

A single scripted test that defines "done" for this document. One owner, one laptop, one
week of company decisions, zero phone calls and zero messages sent to staff.

1. Monday: approve the month's production plan, release a batch for dispatch, and settle a
   stockist claim — all from the inbox.
2. Tuesday: reject a delivery short by 20 kg, let the product draft the debit note, approve
   the vendor payment run with TDS deducted.
3. Wednesday: release a credit hold for a distributor after seeing their ageing and promise
   history; hold another party automatically.
4. Thursday: approve three MR expense claims, one tour programme, and pay the month's
   incentive run.
5. Friday: review the exception dashboard, sign the month's GST draft, and export the
   inspection pack for one product.

Every one of those steps must be executable by one person, in the product, with the
evidence visible on the same screen, and must leave a decision record. If any step requires
asking a person, that is a gap in this document, not a training problem.
