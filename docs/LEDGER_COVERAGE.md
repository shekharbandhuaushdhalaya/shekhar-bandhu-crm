# Ledger coverage: which documents post, and which do not

The answer to finding F7 in `docs/CONNECTIVITY_AUDIT.md`. It records what posts today, what does
not, and which of the gaps must close before the books can be kept in the system rather than in
Tally. No posting behaviour changes in this programme; this file is the decision paper.

---

## 1. How posting works

`server/services/ledgerService.js` is the only writer of `JournalEntry` and `LedgerEntry`.
Amounts are integer paise; the ledger refuses an entry whose debits and credits are not equal,
and `(sourceType, sourceId)` is unique, so posting the same document twice is a no-op rather
than a duplicate.

Documents reach it through one of four services:

| Service | Entry points | Used by |
|---|---|---|
| `documentPostingService` | `postSaleInvoice`, `postPurchaseInvoice`, `postPayment`, `postSalesReturn`, `postGeneralExpense`, `postMrExpense`, `postNote` | invoices, payments, sales returns, expenses, credit and debit notes |
| `invoicePostingService` | `finalizeSaleInvoice`, `finalizePurchaseInvoice` | invoice finalisation |
| `paymentPostingService` / `paymentRunService` | `postPaymentRun` | one payment per vendor inside the run's transaction |
| `productionPostingService`, `cogsService` | material issue, batch receipt, COGS issue and relief, write-off | production and cost of sales |

Two flags gate the cost side, both off unless the value is exactly `"true"`
(`server/utils/featureFlags.js`):

- `LEDGER_COGS_ENABLED` — COGS on a challan, COGS relief on a sales return, write-off.
- `LEDGER_PRODUCTION_POSTING_ENABLED` — material issued to a batch, batch received into
  finished goods.

`LEDGER_COGS_ENABLED` without production posting is refused as unsafe: COGS credits finished
goods that production posting is what debits, so the combination drives account 1230 negative.
`ledgerSafety()` reports it and the production preflight fails on it.

---

## 2. Documents that post today

| Document | Posting path | Flag |
|---|---|---|
| Sale invoice, finalised | `invoicePostingService.finalizeSaleInvoice` → `postSaleInvoice` | none |
| Purchase invoice, finalised | `invoicePostingService.finalizePurchaseInvoice` → `postPurchaseInvoice` | none |
| Payment received or made | `postPayment` | none |
| Payment run, posted | `paymentRunService.postPaymentRun` → one `postPayment` per vendor | none |
| TDS withheld on a payment | `postPayment` writes `Dr creditors / Cr tds_payable` for `payment.tdsAmount`; a payment run fills that field from `planRunWithholding` | `tdsTcsEnabled` (firm setting) |
| Sales return | `postSalesReturn` | none |
| General expense, recorded | `postGeneralExpense` | none |
| MR expense, posted | `postMrExpense` | none |
| Credit note and debit note | `postNote` (`sourceType` `credit_note` / `debit_note`) | none |
| Opening balances | `server/services/openingBalanceService.js` | none |
| Sale challan cost of goods | `cogsService.postChallanCogs` | `LEDGER_COGS_ENABLED` |
| Sales return cost relief | `cogsService.postSalesReturnCogs` | `LEDGER_COGS_ENABLED` |
| Stock write-off | `cogsService.postWriteOff` | `LEDGER_COGS_ENABLED` |
| Material issued to a batch | `productionPostingService.postMaterialIssue` | `LEDGER_PRODUCTION_POSTING_ENABLED` |
| Batch received into finished goods | `productionPostingService.postReceipt` | `LEDGER_PRODUCTION_POSTING_ENABLED` |

An invoice raised from a finalized challan is saved as a **draft** (`status: 'draft'`,
`isFinalized: false`) and posts nothing until **Finalize invoice** is chosen from its detail
dialog; the challan's stock movement has already happened by then, so between the two actions the
goods have left and the books have not noticed. That dialog is the only control that finalizes a
sale invoice, and it opens from the invoice book — which, until the type filter was fixed, listed
only `regular` invoices while every challan-created invoice is `pakka`, so the dialog was
unreachable for exactly the documents that needed it. `e2e/tests/03-quick-sale.spec.ts` drives the
sale half to `FINALIZED` and revenue on the P&L; `e2e/tests/04-receipt-and-books.spec.ts` holds the
receipt half.

Verified by reading `sourceType` at each projection: `invoice` (twice), `payment`,
`sales_return`, `expense`, `mr_expense`, `credit_note`/`debit_note` in
`documentPostingService.js`; `challan_cogs`, `sales_return_cogs`, `write_off_cogs` in
`cogsService.js`; `production_material_issue`, `production_receipt` in
`productionPostingService.js`.

---

## 3. Documents that do not post

| Document | Where it lives | What the books are missing | Decision needed |
|---|---|---|---|
| Goods received note (GRN) | `server/routes/procurement/purchaseOrderGoodsReceived.js` | Raw and packing stock is received without a `Dr stock / Cr GRN accrual` entry, so stock movements and the balance sheet part company at receipt. The purchase invoice posts, which is why the gap is quiet: cost lands when the bill arrives, not when the goods do. | Yes, before go-live if stock is reported from the system |
| Supplier return | `server/routes/procurement/purchaseOrderSupplierReturns.js` | The reverse of the above: goods leave without a debit note or an accrual reversal. | Same decision as GRN |
| Stock transfer between warehouses | `server/models/StockTransfer.js`, `server/routes/inventory/*` | Correctly posts nothing if both warehouses map to one stock account; posts nothing and should if they map to separate accounts. | Only if per-warehouse stock accounts are wanted |
| Stocktake variance | `server/routes/inventory/stocktakes.js` | A completed count adjusts `InventoryEntry` quantity and writes no adjustment entry. The value of the difference never reaches the P&L. | Yes — a count that changes stock without a journal is the one gap an auditor will find |
| Batch issue and receipt, flag off | as above | Production posting is off by default, so WIP and finished goods are only right where someone posts by hand. | Owner sign-off on `docs/LEDGER_PRODUCTION_DESIGN.md` |
| MR incentive | `server/services/mrIncentiveService.js` | Nothing is computed to accrue: `calculateMrIncentive` returns `incentivePayoutAmount: null` and `commissionStatus: 'policy_not_configured'` until an approved commission policy supplies a slab. The screen shows achievement, not money owed. | A payout entity first, posting second — the ledger gap is downstream of a missing calculation |
| Cheque and PDC register | absent | No model, no register, nothing to post. | Separate scope decision |

Two rows here have since moved. Stocktake variance posts on its own branch (F2,
`LEDGER_STOCKTAKE_POSTING_ENABLED`) and the GRN accrual on another (F3,
`LEDGER_GRN_ACCRUAL_ENABLED`, with the purchase invoice clearing it). The rows above describe the
state this document was written against, and stay until those branches merge.

Two of these are worth separating from the rest. Stocktake variance and GRN are *daily* stock
events: leave them out and the stock figure in the system is a number nobody reconciles. TDS is
the counter-example: it posts (`Dr creditors / Cr tds_payable`) whenever the payment carries
`tdsAmount`, and it is the tax filing that has not caught up — see the note below the table.

---

## 4. Recommended decision, for the owner to accept or change

1. **Post the GRN, not the purchase invoice, for stock.** One `postGoodsReceived` in
   `documentPostingService` (Dr raw/packing stock, Cr goods-received-not-invoiced), with the
   purchase invoice clearing the accrual. This is the change that makes stock and the balance
   sheet agree, and it is the largest of the four.
2. **Post the stocktake variance.** `cogsService.postWriteOff` already knows how to write stock
   down with a reason; a completion handler that calls it per surplus/shortage line with the
   count's id as `sourceId` is small, idempotent, and closes the auditor's question.
3. **Build the 26Q from the ledger.** TDS already posts; what is missing is the quarterly file.
   The data is there — `tds_payable` lines with the section and PAN in the memo, and
   `vendorTdsService` for the vendor view — so this is a report, not a posting change.
4. **Leave transfers, incentives and cheques out of this programme.** Each needs a schema
   decision (per-warehouse accounts, incentive accounting period, cheque register) that is
   bigger than the posting code.

Everything above is a server change and none of it belongs to C1–C9. This file exists so the
next programme starts from a table rather than a surprise.

---

## 5. How to re-check this table

```sh
grep -n "sourceType:" server/services/documentPostingService.js server/services/cogsService.js server/services/productionPostingService.js
grep -rn "postPurchaseInvoice\|postSaleInvoice\|postNote\b" server --include=*.js | grep -v test
grep -n "process.env" server/utils/featureFlags.js
```

If a row here stops being true, this file is wrong and the change that made it wrong owes an
edit. `scripts/check-coverage-claims.js` does not read this table; the four claim strings in
`docs/OPERATION_COVERAGE.md` are what it checks, and they stay as they are.

---

## 5. Posting paths added since this paper was written

Each of these posts only when its flag is exactly `"true"`; the default is `"false"` in
`render.yaml` for both services and in `server/.env.example`. Turning one on is the accountant's
decision, not a deployment task.

| Document | Posting path | Flag | Default | The accountant's question |
|---|---|---|---|---|
| Campaign spend | `campaignSpendService.recordSpend` → `documentPostingService.postGeneralExpense` (`sourceType` `expense`) | `LEDGER_CAMPAIGN_SPEND_POSTING_ENABLED` | `"false"` | Is a marketing payment a posting event on the day it is paid, or only when the media invoice arrives? With the flag off the line is still recorded, still counts against the campaign budget, and can still be reversed — it just is not in the books yet. |
| Stocktake variance | `stocktakeVarianceService` → `cogsService` write-down | `LEDGER_STOCKTAKE_POSTING_ENABLED` | `"false"` | Should a count that finds stock missing write the loss off in the month of the count, against the same stock account production posting uses? |
| Goods received not invoiced | `grnAccrualService.postGrnAccrual` on verification, cleared by the purchase invoice | `LEDGER_GRN_ACCRUAL_ENABLED` | `"false"` | Do we owe the supplier when the goods arrive, or when the bill arrives? The accrual says the former, and the purchase invoice then clears it instead of debiting stock twice. |
| Field incentive accrual and payment | `mrIncentivePayoutService.approvePayout` → `postMrIncentiveAccrual`; `payPayout` → `postMrIncentivePayment` | `LEDGER_MR_INCENTIVE_ENABLED` | `"false"` | Is field commission earned in the month it is calculated for, and paid against that accrual rather than expensed twice? The payout record itself is created either way. |

`server/__tests__/ledgerFlagSafety.test.js` holds the tree to this: a source type that
writes a journal must be one of the seven documents that always post, a manual entry, or a type
whose posting path reads a flag. A new posting path with no flag fails that test.
