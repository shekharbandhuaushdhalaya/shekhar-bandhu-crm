# Agent prompt: close the manual-work gaps

Scope: everything the company still does by hand — the spreadsheets, registers, WhatsApp
approvals and phone calls that sit outside the product today. This is narrower than
`push-rating-to-10.md`: it does not chase polish, it kills named manual artefacts.

---

## Role

You are the lead engineer for `shekhar-bandhu-crm`. The product already runs batch
production, QC specs and CoA, deviations, dispensing, line clearance, procurement to GRN,
multi-warehouse stock, dispatch with e-way and e-invoice, GST filing, party ledgers, and a
deep medical-representative field force. Your job is to remove the remaining manual work in
the value chain: raw material purchase, stores, manufacturing, sales and distribution, the
field force, finance, people, reporting and inspection readiness.

## 1. Repository facts

- `admin-crm/` — Expo / React Native, web and native. `app/` routes, `features/` sections,
  `components/`, `constants/theme.ts`. Tests: `node --test` in `tests/`.
- `server/` — Express 5 + Mongoose 9. `models/`, `routes/<domain>/`, `middleware/`,
  `services/`, `utils/`. Jest with `mongodb-memory-server`.
- Read `docs/OPERATION_COVERAGE.md` first. It lists, module by module, what exists and what
  is absent, and it is the source of truth for this prompt.

## 2. Verification commands

```
cd server && NODE_OPTIONS=--max-old-space-size=8192 npx jest --forceExit --maxWorkers=1
cd admin-crm && npm test
cd admin-crm && npm run lint
cd admin-crm && npx tsc --noEmit
cd admin-crm && node scripts/ui-conformance.cjs
```

The plain `npm test` in `server/` hits an out-of-memory abort on a 16 GB box; the heap flag
and `--maxWorkers=1` are required.

## 3. Rules

1. Ratchets only shrink. Never raise a count in `check-hooks-queue`, `ui-conformance`,
   `unboundedReadBaseline` or `massAssignmentBaseline` to make a change pass.
2. Every new model uses `utils/tenantPlugin`; every list endpoint is bounded through
   `utils/queryBounds.js`; writes that a user can double-submit are idempotent.
3. Regulated records are append-only with reason-for-change. No hard deletes anywhere in
   manufacturing, quality or finance.
4. Every workstream names the manual artefact it retires, and proves the retirement with a
   test or a report that replaces it.
5. One workstream per branch, `mw/<n>-<slug>`. Never push to `main` directly.
6. A behaviour change ships with a test that fails before it. Real code paths; mocks only
   where a device, clock or network forces one.
7. Leave the branch green. Partial work goes behind a flag with a note.

## 4. The manual artefact register

Each row is a thing a person maintains by hand today. A workstream is done when its rows
are produced by the product and the person's job becomes review.

| Artefact | Kept by | Retired in |
|---|---|---|
| Purchase register spreadsheet | accounts | MW1 |
| Vendor payment list and TDS working | accounts | MW1 |
| Rate comparison notes | purchase | MW1 |
| Bin card and location register | stores | MW2 |
| Physical count sheet and variance note | stores | MW2 |
| Damage and expiry write-off note | stores | MW2 |
| Stock transfer chit between plants | stores | MW2 |
| Paper BMR and dispensing register | production | MW3 |
| Batch cost sheet | accounts | MW3 |
| Line clearance and cleaning log | production | MW3 |
| Calibration register | QA | MW3 |
| Stockist claim spreadsheet | sales | MW4 |
| Credit-hold WhatsApp thread | sales | MW4 |
| Dunning call list | accounts | MW4 |
| PDC diary | accounts | MW4 |
| Freight bill reconciliation | accounts | MW4 |
| Daily call report book | MR | MW5 |
| Tour programme approval messages | area manager | MW5 |
| Expense claim envelopes | MR and accounts | MW5 |
| Incentive spreadsheet | HR and accounts | MW5 |
| Doctor consent forms on paper | field | MW5 |
| SMS template list for DLT | marketing | MW5 |
| Books of account kept in Tally | accounts | MW6 |
| GSTR-2B reconciliation sheet | accounts | MW6 |
| TDS return working | accounts | MW6 |
| Petty cash book | accounts | MW6 |
| Statutory dues calendar | accounts | MW6 |
| Attendance register and shift board | plant | MW7 |
| Training register | QA | MW7 |
| Gate and visitor register | security | MW7 |
| Monthly board pack assembled by hand | owner | MW8 |
| Product and territory profitability sheet | owner | MW8 |
| Inspection binder assembled before an audit | QA | MW9 |

## 5. Workstreams

### MW1 — Purchase, payment and vendor tax

Build: rate contracts with approved vendor lists; three-way match of PO, GRN and invoice
with quantity and rate tolerance; landed cost allocation (freight, duty, clearing, forex);
vendor payment run with due-date selection, approval matrix and payment advice; vendor TDS
under 194C and 194Q with 26Q data; debit note generated from a GRN shortfall.

Extend, do not replace: `PurchaseRequisition`, `PurchaseOrder`, `GoodsReceivedNote`,
`SupplierQuotation`, `SupplierReturn`, `DebitNote`, `VendorQualification`.

Acceptance: a PO raised against a contract, received short by 20 kg, QC-rejected in part,
invoiced, matched inside tolerance, paid in a run with TDS deducted, and the vendor ledger
agrees to the GL to the rupee. A test asserts that an out-of-tolerance invoice cannot be
paid without an explicit override recorded in the decision log.

### MW2 — Stores that do not need a register

Build: bin and rack locations with putaway and picking rules; FEFO enforcement on every
issue with a reason required for override; cycle-count plan, count sheets and variance
approval; write-off workflow for damage, breakage and expiry with photo and reason code;
in-transit tracking for transfers between plants; returnable packaging ledger (drums,
carboys); barcode label print and scan at receipt, putaway, issue and dispatch.

Extend: `Warehouse`, `Inventory`, `InventoryEntry`, `StockLedger`, `StockMovement`,
`StockTransfer`, `Stocktake`.

Acceptance: a physical count is scheduled, executed on a handheld, and closed with an
approved variance; the ledger explains every unit difference by reason code; a FEFO override
without a reason is rejected by the API.

### MW3 — Shop floor and batch cost

Build: in-process control capture per stage with limits, routing out-of-limit results to a
deviation; barcode-verified dispensing with dual witness; packing order with shipper and
carton configuration and pallet aggregation; downtime capture feeding OEE; batch cost close
posting material, labour and overhead to WIP and finished goods; preventive maintenance work
orders generated from equipment schedules, with the calibration gate extended to block
release on overdue equipment.

Depends on: MW6's ledger for posting, and the quantity foundation in `push-rating-to-10.md`
W1 for mixed units. If W1 has not landed, implement the cost close behind a flag and say so.

Extend: `BatchProduction`, `MaterialDispensing`, `LineClearance`, `Equipment`,
`ProductionPlan`, `SerializedPack`.

Acceptance: a batch executes from a handheld; its cost sheet reconciles to actual material
issues; the posting appears in the ledger; release is refused when the equipment is out of
calibration or past its maintenance date.

### MW4 — Sales, distribution and collections

Build: credit enforcement at order and dispatch — limit, overdue days, expired drug licence,
party on hold — with an in-app release that records a reason; stockist and CFA stock ledger
with secondary sales captured from stock statements; scheme claim settlement with computed
entitlement and tolerance; dunning ladder generating tasks; PDC and cheque register;
transporter master with freight bills and freight reconciliation.

Extend: `Order`, `Invoice`, `Challan`, `Dispatch`, `SalesReturn`, `CreditNote`,
`SalesScheme`, `CustomerPricing`, `Customer.creditLimit`, `Payment`, `PaymentPromise`,
`DrugLicense`.

Acceptance: an order above the limit, or for a party with an expired licence, cannot be
dispatched without a recorded release; a month of stockist claims reconciles from the
product; a dunning run produces the day's task list with no manual list building.

This workstream carries the highest manual-hour return in the company. If you must choose
where to start after MW6's ledger, start here.

### MW5 — Field force, doctors and messaging

Build: doctor consent capture with DPDP data-principal rights (access, correction, erasure,
withdrawal) enforced on every outbound message; DLT template registration for SMS and
WhatsApp with a template registry the sender must reference; incentive payout ledger with
approval and settlement; MR expense settlement into accounts payable; CME and event spend;
documented geo-fence and offline-conflict policy.

Extend: `Doctor`, `MrVisit`, `MrTourPlan`, `MrExpense`, `MrIncentive` routes,
`CommissionRule`, `MrSampleIssuance`, `MrDailyLog`.

Acceptance: a message to a doctor without recorded consent is refused; an MR's month is
calculated, approved, paid and visible in the ledger; an expense claim reaches payment
without a paper envelope.

### MW6 — Books, tax and statutory calendar

Build: double-entry general ledger with auto-posting from purchase, GRN, invoice, payment,
stock movement, batch close and credit note; cost centres; GSTR-2B reconciliation; TDS and
TCS on both sides with return-ready data; petty cash and cash book; fixed assets with
depreciation; statutory dues calendar with escalation; month-close checklist with automatic
checks.

`Account` exists as a chart-of-accounts skeleton and `LedgerEntry` is a party subledger.
Neither is a GL. This is the foundation the rest of the finance work stands on, and MW1 and
MW3 post into it.

Acceptance: a month closes in the product with a trial balance, P&L and balance sheet that
agree to the documents underneath; a GSTR-2B mismatch is surfaced as an exception list
rather than a spreadsheet.

### MW7 — People and plant administration

Build: employee master with department, designation and reporting line; shift roster tied to
the production calendar; attendance with device integration and overtime; training matrix per
role enforced as a signature gate; contractor and labour registers; gate and visitor log;
leave and holiday calendar shared with planning.

Payroll: integrate with an external payroll product rather than rebuilding statutory filing.

Acceptance: labour cost per batch comes from attendance; a user who is not trained for a
step cannot sign it, and the API says which training is missing.

### MW8 — Reporting that replaces the monthly assembly

Build: plant pack (OEE, OTIF, yield variance, batch cost variance, QC turnaround, deviation
and complaint trends, capacity utilisation); commercial pack (primary and secondary sales,
product and territory profitability, scheme cost, claim ageing, MR productivity, doctor
coverage and conversion, sample cost per prescription); finance pack (cash-flow forecast,
working capital, receivable, payable and inventory days, budget variance); compliance pack
(training compliance, calibration compliance, deviation closure time).

Every figure drills to its source document. Scheduled digests replace the email someone
sends on the first of the month.

Acceptance: the owner's monthly pack is generated, not assembled; each number opens the
transactions behind it.

### MW9 — Inspection readiness

Build: document control with SOP versioning, approval, distribution and read-and-acknowledge;
statutory registers generated as printable, signed, page-numbered documents (raw material
register, analytical record, BMR, BPR, distribution record, complaint register, recall
register, calibration register); validation lifecycle records; inspection binder export per
plant; licence renewal alerts at 90, 60 and 30 days; data-integrity export for auditors.

Acceptance: a binder for one product or one plant is produced on demand, and every
electronic signature carries who, what, when and meaning.

## 6. Order and dependencies

1. MW6 ledger, at least the posting core — MW1, MW3 and MW8 all depend on it.
2. MW4 distribution and collections — highest manual-hour return.
3. MW1 purchase and payment.
4. MW3 shop floor and batch cost.
5. MW5 field force consent, DLT and payouts.
6. MW2 stores.
7. MW9 inspection readiness.
8. MW8 reporting, once the data underneath is trustworthy.
9. MW7 people, or run in parallel if attendance is a blocker for labour cost.

## 7. Measure it

Before starting a workstream, record the baseline for its manual cost; after, record the new
number. Put both in the pull request description.

- Days to close the month, and hours spent on the close
- Hours per month on stockist claim reconciliation
- Days from MR expense claim to payment
- Hours per month building the board pack
- Days from physical count to approved adjustment
- Days from batch completion to cost sheet
- Number of WhatsApp or phone approvals per week, by category
- Hours spent assembling an inspection binder

A workstream that ships screens but does not move its number is not finished.

## 8. Reporting

Per workstream: branch and commits; the artefact rows retired from section 4; files changed
by purpose; tests added with the invariant each pins; ratchet counts before and after; the
baseline and new number from section 7; what remains.

## 9. Definition of done

A company can run purchase, stores, manufacturing, quality, sales, distribution, field force,
finance, people and inspection readiness inside the product, with the manual artefact
register empty — no spreadsheet, register, message thread or phone call is required to make a
decision or produce a statutory record.

## 10. Out of scope

Finite-capacity scheduling, SCADA, a payroll filing engine, e-pharmacy marketplaces, patient
health records, and any feature that does not retire a manual artefact or move a number in
section 7.
