# Ledger production posting: work in progress and finished goods

Status: implemented behind `LEDGER_PRODUCTION_POSTING_ENABLED` (default **off**), with
shadow mode. The accountant must answer the decisions in section 6 before the flag is
switched on. Companion document: `docs/LEDGER_COSTING_DESIGN.md` (cost of sales relief).

## 1. What happens today, as the code does it

Every step below was read from the source named beside it. None of them posts a journal.

| Step | What the code writes | Source |
| --- | --- | --- |
| Purchase invoice finalised | Dr stock — raw / packing / finished by item type, Cr creditors | `services/documentPostingService.js#postPurchaseInvoice`, `#bucketKeyForItem` |
| Goods received (GRN gate entry) | `RawMaterialEntry` at `qcStatus: 'under_test'` and a `StockLedger` IN row, at the PO's `unitPrice`. **No journal.** | `routes/procurement/purchaseOrders.js` GRN handler |
| Material dispensed and verified | `RawMaterialEntry.qty -= qtyDispensed`, `RawMaterialLedger` OUT row, `batch.rawMaterialCost += qtyDispensed × entry.purchaseRate`. **No journal.** | `routes/manufacturing/materialDispensing.js` verify handler |
| Batch completed | `InventoryEntry` and `StockLedger` IN at the production warehouse, valued at `rawMaterialCost + overheadCost + jobWorkCharges` allocated across yields by MRP weight; then a `production_transfer` Challan. **No journal.** | `services/challanInventoryService.js#completeProductionReceiptAndCreateTransfer` |
| Batch cancelled | Raw material restored to `RawMaterialEntry`, `RawMaterialLedger` IN row. **No journal.** | `routes/manufacturing/batchProductions/corrections.js` |
| Sale challan posted | `StockLedger` OUT; with `LEDGER_COGS_ENABLED` on, Dr 5040 / Cr 1230 at the issued lot's rate | `services/challanInventoryService.js`, `services/cogsService.js` |

## 2. The gap

Purchase invoices debit stock. Production then consumes that stock and creates new
stock, and neither movement reaches the ledger.

1. **Raw material consumption relieves nothing.** 1210 Raw material stock and 1220
   Packing material stock only ever grow: every purchase debits them, nothing credits
   them. After the first batch the balance is the value of material bought since
   go-live, not the value of material on hand.
2. **Finished goods is never debited by production.** 1230 Finished goods stock receives
   only the purchase invoices for *traded* goods.
3. **Therefore cost of sales relief is unbalanced.** A manufactured lot's `purchaseRate`
   is the allocated production cost, so with `LEDGER_COGS_ENABLED` on, the COGS posting
   credits 1230 for a cost that was never debited. 1230 goes negative by the whole cost
   of every manufactured unit sold. The P&L is right; the balance sheet is not.

This is why `LEDGER_COGS_ENABLED` must not be switched on before production posting is
also on. The guard in section 5 enforces that ordering.

## 3. Journals this design adds

Both are flag-gated by `LEDGER_PRODUCTION_POSTING_ENABLED`, idempotent on
`(sourceType, sourceId)`, respect the period lock, and are corrected by reversal only.

| Event | Debit | Credit | Source type | Source id |
| --- | --- | --- | --- | --- |
| (i) Material issued to a batch | 1235 Work in progress | 1210 Raw material stock, and 1220 Packing material stock for packaging lines | `production_material_issue` | the `MaterialDispensing` id |
| (ii) Batch received as finished goods | 1230 Finished goods stock | 1235 Work in progress | `production_receipt` | the `BatchProduction` id |
| (iii) Labour and overhead absorbed | — out of scope, see section 7 | | | |
| (iv) Batch cancelled before completion | reverses (i) per dispensing record | | `reversal` | the original journal id |

Amounts:

- (i) is `qtyDispensed × RawMaterialEntry.purchaseRate`, summed per stock bucket. The
  bucket follows the material's `materialType`: `packaging` credits 1220, everything
  else credits 1210. That is the same classification the purchase invoice used to debit
  the account, so the two sides agree by construction.
- (ii) is `batch.rawMaterialCost`, the sum of the same issues, so (ii) exactly clears
  (i) for a completed batch. WIP is therefore zero after every completed batch, which is
  the property the test asserts.
- (iv) reverses each `production_material_issue` journal of the batch with a reason that
  names the cancellation. A cancellation inside a locked period fails, which is the
  correct outcome: the accountant reopens the period or reverses manually.

## 4. Shadow mode

With the flag off nothing is written. `GET /api/accounting/production/shadow-report`
reads the batches and dispensing records in a window and reports, per batch, what would
have been posted: the material issue per stock bucket, the finished-goods receipt, and
which consumption lines carry no rate. `GET /api/accounting/production/status` reports
both ledger flags and the safety verdict. The report is computed from the documents, so
it cannot go stale, and it caps at 500 batches and says so (`truncated`).

## 5. The safety guard

`GET /api/accounting/cogs/status` and `GET /api/accounting/production/status` both
report `safety: 'unsafe: production posting off'` when `LEDGER_COGS_ENABLED` is on and
`LEDGER_PRODUCTION_POSTING_ENABLED` is off, because that combination relieves inventory
that was never received. `npm run preflight:production` fails on the same combination in
production mode and warns outside it. The check lives in
`utils/featureFlags.js#ledgerSafety` so the endpoint, the preflight and the test read one
implementation.

## 6. Decisions the accountant must confirm

1. **Costing basis for manufactured stock.** The implementation follows
   `docs/LEDGER_COSTING_DESIGN.md`: the lot that was issued carries its own recorded
   rate. For a manufactured lot that rate is the batch's allocated cost per unit. Is that
   the basis to use for stock valuation, or should manufactured stock be valued at
   material cost only until overhead absorption is designed?
2. **The WIP account.** A new asset account `1235 Work in progress` under Inventory
   (1200) is used. Is one WIP account acceptable, or does the firm want WIP split by
   manufacturing unit or by product line?
3. **Overhead and labour.** The batch records `overheadCost` and `jobWorkCharges`, and the
   stock ledger values finished goods at material **plus** those. This design posts the
   receipt at material cost only, because no journal anywhere debits an overhead expense
   — the figure is entered by the factory, not derived from a payment. The result is a
   known, visible difference: the 1230 ledger balance is lower than the stock ledger's
   finished-goods valuation by exactly the overhead and job-work share. Two ways to close
   it, and the choice is the accountant's:
   - **Option A (recommended).** Value manufactured lots at material cost in the stock
     ledger as well, so the two agree, and expense overhead when it is actually paid.
     This is a change to `completeProductionReceiptAndCreateTransfer`, not to the ledger.
   - **Option B.** Post absorption: Dr 5110 Direct labour / 5120 Factory overheads,
     Cr 1235 Work in progress, for the batch's entered overhead. This makes the ledger
     agree with the stock ledger, but the debit is not backed by any payment journal, so
     the expense is asserted rather than evidenced.
4. **Yield variance.** When `actualYieldQty` differs from `plannedQty`, the material cost
   per unit rises or falls and WIP still clears to zero because the receipt posts the
   same total. Should the variance be split out to a separate account (a yield variance
   line), or is the per-unit cost change enough? Today it is the per-unit cost change.
5. **Rejected and scrapped batches.** A batch that is rejected after completion has
   already posted a finished-goods receipt. The reversal today is the general write-off
   path (Dr 5050 / Cr 1230). Should rejection instead reverse the receipt back to WIP, or
   go to a dedicated scrap account?
6. **Opening stock.** Raw material, packing material and finished goods balances must be
   agreed and, if needed, corrected through an opening balance journal **before** the
   flags go on. The production postings assume the stock accounts start at the value of
   stock on hand.

## 7. Deliberately out of scope

- **Labour and overhead absorption** (section 6.3). Not posted. Documented, measured and
  visible rather than guessed.
- **WIP valuation of partially completed batches.** WIP carries the material issued to an
  in-progress batch. A batch that stays in progress across a period end leaves that
  balance in WIP, which is the correct treatment; no stage-completion split is attempted.
- **Scrap inside a stage.** `stage.lossQty` and `lossItems` are recorded on the batch but
  do not move money. They are part of the material cost of the batch, which is already
  posted at issue time.
- **GRN postings and a GRNI clearing account.** See section 8: the GRN creates stock
  before the invoice exists, so a receipt posting would need a clearing liability. Not
  implemented in this phase.
- **Back-posting production for historical batches.** The documents carry what is needed,
  but posting into closed periods restates them. That is an accountant decision.

## 8. The receipt timing gap (GRN before invoice)

An earlier version of `docs/LEDGER_COSTING_DESIGN.md` claimed there was no GRN model,
route or posting. That was wrong, and it mattered: a GRN **does** create stock before the
purchase invoice exists.

What the code does, in order:

1. `POST /api/purchase-orders/:id/grn` writes `RawMaterialEntry` rows at
   `qcStatus: 'under_test'` (or increments `InventoryEntry` for products) and a
   `StockLedger` IN row, at the PO's `unitPrice`. It posts no journal.
2. The goods are physically on the shelf and in the stock ledger, but the accounting
   ledger has no asset and no liability for them.
3. Later, the purchase invoice posts Dr stock / Cr creditors. The stock debit lands in the
   same account, at the invoice's rate, which may differ from the PO rate used by the GRN.

Consequences today:

- Between receipt and invoice, the stock ledger's quantity is ahead of the ledger's value.
  The difference is the value of goods received but not billed.
- If the invoice never arrives (a disputed delivery), the stock is on the shelf and in no
  ledger at all.
- The GRN and the invoice may disagree on rate, so the stock debit is the invoice's number
  and the receipt's `purchaseRate` is the PO's number. The production issue uses the
  **entry's** rate, so material cost in the ledger follows the invoice only if the two
  agree.

The GRNI option, for when a receipt posting is wanted: the GRN posts Dr stock / Cr a
`GRNI clearing` liability at the PO rate, and the purchase invoice then debits GRNI
instead of stock, with any rate difference landing on a purchase-price-variance account.
That is the standard treatment and it is what this codebase would need if the gap ever
becomes material. It is **not** implemented here: it needs a new liability account, a
decision on which rate wins, and a policy for a GRN that is never invoiced — all of them
accountant decisions, and the purchase invoice remains the document of record today.
