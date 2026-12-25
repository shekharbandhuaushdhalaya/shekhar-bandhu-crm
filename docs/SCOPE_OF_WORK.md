# Scope of work: what this programme delivers

This is the boundary document. It says what the go-live programme covers, what it deliberately
does not, and what "done" means for each part. Anything outside it is a new conversation, not a
late addition to this one.

## 1. In scope

| Area | What is in it | Where it lives |
|---|---|---|
| Sales | invoices, credit and debit notes, sales returns, quotations, orders, challans, dispatch, recurring invoices | `server/routes/sales`, `admin-crm/app/invoices` and siblings |
| Inventory | stock entries, transfers, adjustments, stocktakes, reconciliation, packing and serialisation | `server/routes/inventory`, `admin-crm/app/inventories` |
| Manufacturing | batches, dispensing, QC, release, corrections, production plans, quarantine, deviations | `server/routes/manufacturing`, `admin-crm/app/factory` |
| Procurement | purchase orders, requisitions, quotations, goods received notes, supplier returns | `server/routes/procurement`, `admin-crm/app/purchase-orders` |
| Finance | general expenses, payments, ledger posting, reconciliation, ageing, GST returns | `server/routes/finance`, `server/services/*Posting*`, `admin-crm/app/accounting` |
| CRM and field force | doctors, chemists, contacts, leads, MR hierarchy, visits, attendance, expenses, campaigns | `server/routes/crm`, `server/routes/marketing`, `admin-crm/app/salescrm` |
| Platform | authentication, RBAC, audit log, settings, automation, document numbering, idempotency | `server/routes/auth`, `server/routes/system`, `admin-crm/app/rbac` |

## 2. Out of scope

- Per-warehouse stock accounts. Every warehouse posts to the same inventory accounts. The
  decision is recorded in `LEDGER_COVERAGE.md`; it is not part of this programme.
- Payroll. Salaries are a chart account (5310) and a general expense; there is no payroll run.
- Cheque printing and a cheque register.
- Multi-currency. Amounts are rupees; the ledger stores minor units.
- Any change to an existing posting amount or account. The programme adds flags and evidence; it
  does not re-price anything.

## 3. What "done" means

A part is done when all of these hold, not when the screen works:

1. The behaviour has a test that fails without it.
2. The server suite, client typecheck, client lint, UI conformance and client tests are green.
3. `node scripts/check-task-scope.js <task>` passes for the branch that carries it.
4. The documents in this folder say what the behaviour is, and the numbers in them are true.

## 4. The documents in this folder

| Document | Answers |
|---|---|
| `SCOPE_OF_WORK.md` | this file: what is covered, what is not |
| `IMPLEMENTATION_PLAN.md` | the order the work ships in, and the gate between steps |
| `CHARTERED_ACCOUNTS.md` | which accounts each posting path may touch |
| `SIGN_OFF_MATRIX.md` | who signs which decision |
| `FEATURE_MATRIX.md` | every screen, what it moves, who it is for |
| `ACCESS_MATRIX.md` | every permission and which role has it |
| `SLA.md` | the availability and recovery commitments, and their basis |
| `SUPPORT_MATRIX.md` | who to call, in what order, for what |
| `REMAINING_ROADMAP.md` | what is left after this programme |
| `baseline/AFTER.json` | the same facts, machine-readable |
