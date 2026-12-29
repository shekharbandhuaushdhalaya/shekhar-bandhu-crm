# Full operation scope

What this system must cover to run an Ayurvedic manufacturer end to end: raw material
purchase, stores, manufacturing, quality, sales and distribution, the medical
representative field force, finance, people and statutory compliance.

Status is checked against `server/models`, `server/routes` and `admin-crm/app`:

- **exists** — modelled, routed and tested; may still need depth
- **partial** — data exists but a workflow, enforcement or document is missing
- **absent** — nothing in the codebase

Each module ends with a *done means* line. A module is not finished because the screen
exists; it is finished when that line is true.

---

## 1. Operating model in scope

One company (one or more firms), one or more plants, job work or contract manufacturing
where it applies, distribution through stockists to chemists, a field force calling on
doctors, GST-registered sales. Multi-firm is handled by the tenant plugin, multi-plant by
`ManufacturingUnit`.

---

## 2. Module map

| # | Module | Status |
|---|--------|--------|
| M1 | Masters and foundation data | partial |
| M2 | Procurement: requisition to payment | partial |
| M3 | Stores and inventory | partial |
| M4 | Production planning | partial |
| M5 | Production execution | partial |
| M6 | Quality management | partial |
| M7 | Maintenance, calibration and utilities | partial |
| M8 | Sales and distribution: order to cash | partial |
| M9 | Field force and doctors | exists |
| M10 | Finance and controlling | partial |
| M11 | People and plant administration | absent |
| M12 | Compliance and documents | partial |
| M13 | Analytics and management reporting | partial |
| M14 | Platform and integrations | partial |

---

## 3. Module catalogue

### M1 Masters and foundation data — partial

- Company, firm, plant, department, cost centre, shift calendar
- **Unit of measure with conversions** (kg/g/mg, L/ml, pcs/box/carton/shipper), and a
  bulk-versus-packed quantity on every stock record
- Item master by type: raw material, packing material, semi-finished bulk, finished good,
  consumable, spare; with HSN, GST rate, shelf life, storage condition, licence class
- **Multi-level BOM**: bulk manufactured, then packed, with routing (operations, work
  centre, standard time) per level
- Parties: customer with trade category and credit terms, vendor, transporter, stockist,
  chemist, doctor, employee. A vendor carries a TDS section (194C, 194J, 194J technical or
  194Q) and whether it is a company or not, which is what decides the 194C rate; MSME status
  is still not modelled
- Price lists by channel and scheme, tax masters, licence register with expiry alerts

Status: items, parties, single-level BOM and pricing exist. UOM, multi-level BOM, routing,
cost centres, transporter and employee masters do not.

Done means: a new firm is created with masters imported from a spreadsheet, and a batch of
a two-level product can be planned and costed without a single free-text unit.

### M2 Procurement — partial

- Rate contracts and approved vendor list per material
- Requisition → RFQ → quotation comparison → PO → GRN → QC → invoice
- **Three-way match** (PO, GRN, invoice): the quantity billed may not exceed what the gate
  accepted on the GRN, counted across every invoice for that receipt, and the billed rate may
  not exceed the ordered rate by more than `THREE_WAY_RATE_TOLERANCE_PCT` (default 2). It runs
  when a purchase invoice names its receipt (`grnId` / `grnNo`); a bill that names none is
  posted as before, because a control that fires on documents it cannot see gets turned off
- **Landed cost**: freight, duty, clearing, forex on import POs
- Vendor returns, debit notes, replacement tracking
- **Payment run**: due-date selection, approval matrix and payment advice exist
  (`/api/payment-runs`: build from the invoices due on a date, a second person approves,
  one payment per vendor is posted in one transaction, the advice groups the bills by
  vendor), and the `/payments/runs` screen behind it. **Vendor TDS** exists as a decision:
  `server/utils/vendorTds.js` holds the 194C, 194J and 194Q rates, floors and the 206AA
  no-PAN rate, and `GET /api/finance/vendor-tds` reads the year from payments and purchases.
  Posting a run withholds: the payment settles the bill gross, the bank gives up the net, and
  the difference sits in `tds_payable` (`Payment.tdsAmount`, `Payment.settledAmount`), catching
  up any earlier shortfall. The 26Q return file is not produced
- Vendor performance: on-time, rejection rate, price trend

Status: PR, PO, GRN, quarantine, quotations, qualification, scorecard, supplier returns,
three-way match, the payment run and the vendor TDS decision exist. Rate contracts and landed
cost are absent.
The three-way match has no picker yet: the purchase invoice form carries a free-text receipt
number, so the next step is choosing the GRN and prefilling the lines from it.

Done means: a PO is raised against a contract, received, partly QC-rejected, invoiced,
matched within tolerance, paid in a run with TDS deducted, and the vendor ledger agrees to
the GL to the rupee.

### M3 Stores and inventory — partial

- Bin and rack locations, putaway and picking rules, **FEFO enforcement** on issue
- Quarantine, approved, rejected and hold statuses that move only through QC
- Cycle-count plan, count sheets, variance approval, adjustment with reason
- Write-off for damage, breakage and expiry with approval
- Transfers between warehouses and plants, in-transit tracking
- Returnable packaging (drums, carboys) ledger
- Barcode/QR printing and scanning at receipt, putaway, issue and dispatch

Status: multi-warehouse stock, ledger, movements, transfers, stocktake and reconciliation
exist. Bins, cycle-count planning, write-off workflow, in-transit and barcode-directed
movement are absent.

Programme note (C5): a count can now be seen and run from the app — the stocktake list, create
and complete endpoints were wired into a screen. The variance still posts no journal; that gap
is row four of `docs/LEDGER_COVERAGE.md`, and closing it is a server change.

Done means: a physical count is scheduled, executed on a handheld, reconciled with an
approved variance, and the ledger explains every unit difference by reason code.

### M4 Production planning — partial

- Demand forecast from history and field-force input
- **MRP**: net requirement from plan, on-hand, WIP, open PO and safety stock; suggested POs
  and batch orders
- Rough-cut capacity against line and shift calendars, with overload warnings
- Batch sizing, changeover and cleaning time between products
- Plan approval, revision history, plan-versus-actual

Status: `demandForecasting` and `materialRequirementsPlan` compute requirement, and
`ProductionPlan` stores a formulation snapshot per batch. Capacity, calendars, safety stock
and approval workflow are absent.

Done means: a monthly plan is generated, capacity-checked, approved, and converted to batch
orders and purchase requisitions in one action, every number traceable to a source.

### M5 Production execution — partial

- Batch order release, material issue against the BOM, FEFO batch selection
- **Weighing and dispensing** with barcode verification and dual witness
- Stage-wise in-process controls with limits, recorded on the floor
- Equipment and line clearance per batch, cleaning records
- Yield per stage, process loss, rework, by-product
- Packing order: packing BOM, shipper and carton configuration, pallet aggregation
- Downtime capture and OEE
- **Batch cost close**: actual material, labour, overhead, variance to standard
- Electronic batch record: who did what, when, with signature meaning

Status: batch production, dispensing, line clearance, stage yields, deviations and three
cost fields exist. IPC capture, weighing integration, packing order, downtime, OEE and a
cost close that posts to the ledger are absent.

Done means: a batch is executed from a tablet on the floor, and at close the cost sheet
reconciles to material issues and posts to WIP and finished goods in the GL.

### M6 Quality management — partial

- Specification and test method masters, sampling plans
- Incoming, in-process and finished QC with results against limits
- CoA generation and a release-to-market gate per market
- **OOS/OOT investigation** with phase I/II, hypothesis testing, conclusion
- Deviation and CAPA with effectiveness check, **change control**
- Complaints linked to batch, recall with mock-recall drills and timing
- Stability programme with pull schedule and trend
- Vendor qualification and audit schedule, internal audit and self-inspection
- **APQR** data pack per product per year
- Retention samples and reference standards
- Environmental monitoring: HVAC, water system, pest control

Status: specs, CoA, deviation/CAPA, internal audit, stability, retention, recall, vendor
qualification and training records exist. OOS/OOT, change control, APQR, mock recall,
environmental monitoring and effectiveness checks are absent.

Done means: an inspector asks for any batch's quality record and gets a complete, signed,
immutable pack without anyone assembling it by hand.

### M7 Maintenance, calibration and utilities — partial

- Asset register with depreciation and book value
- Equipment master with criticality, spares list, AMC contracts
- **Preventive maintenance that generates work orders** with due-date escalation
- Breakdown logging with downtime feeding OEE
- Calibration schedule, certificates, and a gate that blocks an out-of-calibration
  instrument
- Utility monitoring: power, steam, compressed air, chilled water, HVAC differential
  pressure, temperature and humidity logs

Status: `Equipment` holds calibration due dates, calibration logs and maintenance logs, and a
calibration gate exists in manufacturing. Asset register, work orders, spares and utility
logs are absent.

Done means: no batch is released on equipment that is out of calibration or past its
preventive maintenance date, and the maintenance team works from a generated schedule.

### M8 Sales and distribution — partial

- Quotation, order, credit check, allocation, dispatch, invoice, e-way bill, e-invoice
- **Credit control that blocks**: limit, overdue days, expired drug licence, party on hold
- Price lists, schemes, channel discounts, and **scheme claim settlement**
- **Stockist and CFA stock ledger with secondary sales** from stock statements
- Near-expiry and expiry return policy with approval and credit note
- Transporter master, freight bills, freight reconciliation
- Collections: ageing ladder, dunning, PDC/cheque register, promises with follow-up tasks
- Customer portal: order, invoice, ledger, complaint, product query
- Returns with reason codes and a replacement-or-credit decision

Status: orders, invoices, challans, dispatch, courier tracking, returns, credit/debit notes,
schemes, targets, pricing, portal, payment gateway, e-way and GST filing exist. Credit
enforcement is built but **switched off** (`CREDIT_CONTROL_MODE=off`) until the accounting
questions in `docs/CREDIT_CONTROL_DESIGN.md` are answered; secondary sales, claim
settlement, dunning, PDC, transporter and freight are absent.

Programme note (C7): recurring order templates are wired into the app. The template raises a
sales order on each run, never an invoice, so the screen is called Recurring orders and says
that goods move when a sale challan is finalised. The customer portal entry above is the
server side only; its future is decided in `docs/PORTAL_DECISION.md`.

Done means: an order above the credit limit, or for a party with an expired licence, cannot
be dispatched, and month-end stockist claim reconciliation is a report rather than an Excel
exercise.

### M9 Field force and doctors — exists

The strongest module.

Present: MR master and hierarchy, territory assignment, doctor and chemist masters, doctor
matrix and coverage targets, daily call report, geo-tagged visits, tour programme and
permanent journey plan with approval, leaves, expenses, sample bag, issuance, OTP
confirmation, return and stock, gifts and inputs, commission rules, targets and leaderboard,
field intelligence, sample conversion, campaigns with spend lines that post to marketing
expense (`server/models/CampaignSpend.js`), and consent: per-doctor, per-channel
marketing and service consent recorded on the doctor's own record and enforced inside the
single outbound message primitive (`server/utils/whatsappService.js`), so no caller can send
marketing to a person who has not agreed. SMS goes out on a DLT template that must be
registered, approved and of a matching category (`server/models/SmsTemplate.js`).

Still needed:

- **DPDP data-principal rights: access and correction** — consent is captured, withdrawn and
  enforced, and erasure now has a workflow (`server/models/ErasureRequest.js`,
  `server/services/erasureRequestService.js`, the queue at `/privacy/erasure-requests`), but
  access and correction requests still have no queue or deadline
- **Consent notice versions** — the wording version is stored with each grant; there is no
  register of past wordings or a re-consent run when the wording changes
- **DLT entity and sender-id registration** — templates carry the ids but nothing checks
  them against the operator's records
- **Incentive payout posting is switched off** — the payout record, the maker-checker
  approval and the payment now exist (`server/services/mrIncentivePayoutService.js`,
  `server/models/MrIncentivePayout.js`), and approving or paying posts when
  `LEDGER_MR_INCENTIVE_ENABLED=true`. The flag is off, so a deployment still records
  payouts without journal entries; no screen drives the payout yet either
- Expense settlement into accounts payable
- CME and event spend
- Geo-fence policy and offline conflict policy documented and enforced

Programme note (C8): sample conversion now has a screen — samples given against a
representative, doctor and product, and a convert step with the prescription value. The
screen prints the server's own conversion rate rather than recomputing one. The model's
`no_conversion` status is reachable by no route; the screen offers the filter and says so.

Done means: a doctor's consent state is recorded and enforced on every message, and an MR's
monthly incentive is calculated, approved, paid and visible in the ledger.

### M10 Finance and controlling — partial

**Exists**

- **Double-entry general ledger** — `server/models/LedgerAccount.js`, `JournalEntry.js`,
  `LedgerEntry.js`, `LedgerPeriod.js`, posted to by `server/services/ledgerService.js` and the
  four posting services (`documentPostingService`, `invoicePostingService`,
  `paymentPostingService`, `productionPostingService`).
- **Journal entries with reversal, period lock, close and reopen** — `server/routes/accounting/index.js`.
- **Financial statements** — trial balance, profit and loss, balance sheet, from the same router.
- **Batch and product costing, COGS** — `server/services/cogsService.js`,
  `/api/accounting/cogs/*` and `/api/accounting/production/*`, with a shadow report.
- **Chart of accounts and opening balances** — `/api/accounting/accounts`,
  `/api/accounting/opening-balances`.
- **Party subledgers and receivables ageing** — `/api/payments/ageing`,
  `/api/payments/receivables/ageing`.
- **Payments, gateway and bank reconciliation** — `server/models/Payment.js`,
  `server/models/BankStatement.js`, `server/routes/finance/bankReconciliations.js`,
  `server/routes/finance/paymentGateway.js`.
- **GST filing** — `server/models/GstFiling.js`, `server/routes/finance/gstReturns.js`.
- **TDS/TCS summary, sales side** — `/api/finance/tds-tcs-summary`. TDS and TCS are opt-in per
  firm (`SystemSettings.tdsTcsEnabled`, off by default): while the switch is off, invoice
  finalize adds neither, and the summary reports `enabled: false` while still showing whatever
  TCS history exists.
- **Expenses** — `server/models/GeneralExpense.js`, `server/routes/finance/generalExpenses.js`.
- **Dunning** — `server/services/rules/dunning.js`, as an automation rule.
- **Payment runs** — `/api/payment-runs`, `server/services/paymentRunService.js`, and the
  `/payments/runs` screen: build a draft from the invoices due by a date, approve it with a
  second person, post one payment per vendor in a single transaction, print the vendor-wise
  advice. No bank file is produced: posting writes the ledger, a human still pays the bank.
- **Audit trail read** — `server/models/AuditLog.js`, `server/routes/system/system.js`.

**Absent**

- Cost centres, budgets and budget-versus-actual. A campaign budget is a marketing plan, not
  an accounting budget: the spend that posts is measured, the plan it is measured against is
  not.
- Fixed assets, depreciation and disposal.
- Cash book, petty cash, loans and interest.
- The 26Q file. TDS withholds and posts (`Dr creditors / Cr tds_payable`, `tdsTcsEnabled` per
  firm); nothing assembles the quarterly return from those lines.
- GSTR-2B reconciliation and the statutory filing calendar.
- Multi-bank and PDC registers, cheque printing.
- Cash flow statement. Trial balance, P&L and balance sheet exist; the third statement does not.
- Auditor pack: ledger extract, audit-trail export, confirmations.
- Payment execution. A payment run produces decisions; nothing writes a bank instruction.

Programme note (C6, C9): general expenses are recorded from the app and posted to the ledger in
the same transaction, so an expense entered today is in the books today. Which other documents
post and which do not — GRN, supplier return, stocktake variance, incentives, TDS withholding —
is the table in `docs/LEDGER_COVERAGE.md`, with a recommendation for the four that matter.

Status: the general ledger, the three primary statements, costing and the statutory filings
exist. What is missing is the controlling layer around them — cost centres, budgets, fixed
assets, TDS withholding, 2B reconciliation, cash flow and payment execution — and the auditor
pack. `scripts/check-coverage-claims.js` holds these claims as data and fails when one of
them stops being true in either direction.

Done means: the accountant closes a month in the system, not in Tally, and every figure in
the P&L drills down to a document.

### M11 People and plant administration — absent

- Employee master, department, designation, reporting line
- Shift roster, attendance and biometric integration, overtime
- Payroll with PF, ESI, PT and TDS, payslips, full-and-final settlement
- Contractor and labour management with statutory registers
- Training matrix tied to job role, with competency sign-off before a person may sign a
  batch record
- Gate entry, visitor log, security rounds
- Leave and holiday calendar shared with production planning

Done means: labour cost per batch comes from attendance, and nobody can sign a
manufacturing step they are not trained and authorised for.

### M12 Compliance and documents — partial

- Document control: SOP master, versioning, approval, distribution, read-and-acknowledge
- **Statutory registers as printable, signed, page-numbered documents**: raw material
  register, analytical record, BMR, BPR, distribution record, complaint register, recall
  register, calibration register
- Validation lifecycle: URS, IQ, OQ, PQ, revalidation triggers
- Data integrity: immutable audit trail with reason for change, no hard delete, signature
  manifest (who, what, when, meaning), retention class per record
- Licence register with renewal alerts (drug, factory, pollution, fire, boiler, weights and
  measures)
- Inspection binder export per plant
- DPDP Act 2023: consent, notice, data-principal requests, breach log, retention policy

Status: audit log with before/after and reason, dual e-signature on some manufacturing
flows, drug licences and internal audit exist. Document control, statutory register
printing, validation, licence alerts and DPDP are absent.

Done means: a factory inspector is handed a binder produced by the system, and every
electronic signature carries a defensible manifest.

### M13 Analytics and management reporting — partial

- Plant: OEE, OTIF, yield variance, batch cost variance, QC turnaround, deviation trend,
  complaint and recall trend, capacity utilisation
- Commercial: primary and secondary sales, product and territory profitability, scheme
  cost, claim ageing, MR productivity, doctor coverage and conversion, sample cost per
  prescription
- Finance: cash-flow forecast, working capital, receivable, payable and inventory days,
  budget variance
- Compliance: training compliance, calibration compliance, deviation closure time, APQR
  readiness
- Board pack export, scheduled digests, drill-down from every figure to source documents

Status: dashboards, custom reports, digests, forecasting, sales intelligence, MR leaderboard
and workspace summary exist. Cost, plant and compliance analytics are absent.

Done means: every number on the owner's monthly pack is clickable down to the transaction.

### M14 Platform and integrations — partial

- RBAC with role templates per plant and department, approval limits, segregation of duties
- SSO, MFA, session policy
- Integrations: GST e-invoice and e-way, payment gateway, bank statement, SMS with DLT,
  WhatsApp Business, email, Tally export or bridge, biometric device, weighing scale,
  barcode printers and handhelds
- Offline-first shop floor and field app with deterministic conflict resolution
- Observability: error tracking, structured logs, alerting, uptime checks
- Backup, restore drill, DR runbook, retention and purge jobs
- Performance budgets and accessibility checks in CI
- Multi-plant and multi-firm isolation proven by test

Status: RBAC, MFA, CSP reporting, idempotency, notifications, Tally sync, payment gateway,
e-way, offline writes and performance budgets exist. SSO, device integrations, observability
wiring, accessibility checks and a DR drill in CI are partial or absent.

Done means: a new plant goes live with its own roles and data isolation, proven by a test
that fails if isolation breaks.

---

## 4. Cross-cutting requirements

- **Data integrity**: append-only audit for every regulated record, reason for change, no
  hard delete, retention class per record, export for auditors.
- **Segregation of duties**: whoever creates a batch cannot release it; whoever raises a PO
  cannot pay it. Enforced by role, not convention.
- **Numbers**: one money type, one quantity type, one rounding policy, no float arithmetic
  in totals.
- **Time**: one timezone policy for plant records, IST for statutory documents.
- **Offline**: defined for shop floor and field, never for finance postings.
- **Security**: least privilege, secrets in a manager, no PII in logs, CSP enforced.

---

## 5. Who uses what

| Role | Modules |
|------|---------|
| Owner / director | M13, M10, approvals in M2 and M8 |
| Plant head | M4, M5, M7, M13 |
| QC / QA head | M6, M12, release gates in M5 |
| Stores | receiving in M2, M3, barcode |
| Production supervisor | M5 on handheld |
| Accounts | payment run in M2, collections in M8, M10 |
| Sales and distribution | M8, secondary sales |
| MR | M9 mobile |
| Area manager | approvals in M9, M13 |
| Auditor / inspector | read-only packs in M12 |

---

## 6. Sequencing

1. **Foundation** — M1 UOM and multi-level BOM, M10 GL with auto-posting, onboarding and
   master import. Nothing else is trustworthy before this.
2. **Money in and out** — M8 credit enforcement and dunning, M2 payment run with vendor TDS,
   M10 GST 2B and statutory calendar.
3. **Distribution depth** — stockist ledger, secondary sales, scheme claim settlement.
4. **Plant depth** — M5 IPC and packing, batch cost close, M7 work orders.
5. **Quality and compliance** — M6 OOS/OOT, change control, APQR; M12 document control,
   registers, DPDP, DLT.
6. **People** — M11 attendance and payroll, or integration with an existing payroll product.
7. **Intelligence** — M13 plant, cost and compliance analytics.

Dependencies: batch cost close needs M1 UOM and M10 GL. Credit enforcement needs M8 ageing
from M10. Scheme claims need secondary sales. APQR needs complete M5 and M6 records.

---

## 7. Explicitly out of scope

- Finite-capacity scheduling and advanced planning and scheduling
- MES beyond IPC and OEE (machine telemetry, SCADA)
- A payroll statutory filing engine if an external payroll product is retained
- Export documentation beyond commercial invoice and certificate of origin
- E-pharmacy marketplace integration
- Any feature that requires holding patient health records

---

## 8. Definition of done, project level

The system runs a plant when: a purchase is raised, received, QC-released, invoiced, matched
and paid; a batch is planned, executed on the floor, released by QA, costed and posted; a
sale is dispatched within credit control, invoiced, e-invoiced, delivered and collected; a
stockist claim is settled; an MR is paid an incentive; and the month closes with a P&L that
agrees to the documents underneath it — with every regulated record signed, immutable and
printable.

---

## 9. What a consistency pass can and cannot change here

The statuses above are about **scope**: whether a module exists, is partial, or is absent. The
consistency programme (`docs/CONSISTENCY.md`) measures something else — whether the facts a module
already has are written down once. A module can be `exists` and still have been charging the wrong
tax split (H4), printing three different money formats (H6a), or refusing a delete for the wrong
reason (H7a).

So this page is not updated by that programme, with three exceptions worth naming:

| Module | What the programme changed |
|---|---|
| Sales — ageing and receivables | one money format on the ageing page; a customer row that reads like the total above it |
| Parties — customers and vendors | a delete whose reference count could not be read now refuses instead of deleting |
| Statutory — GST | one state list, generated from the server's; supply type resolved from the firm rather than a defaulted Uttar Pradesh |

None of those moves a module from `partial` to `exists`. They are the difference between a module
that is in scope and a module whose numbers agree with themselves.
