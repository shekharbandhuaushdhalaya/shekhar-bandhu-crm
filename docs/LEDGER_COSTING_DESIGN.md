# Ledger costing: cost of goods sold and inventory relief

Status: proposed, implemented behind `LEDGER_COGS_ENABLED` (default **off**). The
accountant must confirm the four decisions in the last section before the flag is
switched on in production.

## 1. What posts today

Every money document posts through `server/services/documentPostingService.js` inside the
transaction that writes the document. Amounts are converted to paise once, and any
residue lands on `Rounding differences` (5360).

| Event | Debit | Credit | Source type |
| --- | --- | --- | --- |
| Sale invoice finalised | Sundry debtors (gross) | Sales (net), Output CGST/SGST/IGST, TCS payable | `invoice` |
| Purchase invoice finalised | Stock — finished / raw / packing (by item type), Input CGST/SGST/IGST | Sundry creditors (gross) | `invoice` |
| Receipt from customer | Cash or Bank | Sundry debtors | `payment` |
| Payment to vendor | Sundry creditors | Cash or Bank | `payment` |
| Gateway settlement | Cash or Bank | Payment gateway clearing | `payment` |
| Sales return posted | Sales returns, Output tax (reversed) | Sundry debtors | `sales_return` |
| Credit note (sales return) | Sales returns | Sundry debtors | `note` |
| Debit note (purchase return) | Sundry creditors | Purchase returns | `note` |
| General expense | Expense account | Cash or Bank | `general_expense` |
| MR field expense | Field expenses | Bank | `mr_expense` |
| Opening balances | Per line | Opening balance equity | `opening_balance` |

There is no general expense or note posting for stock: those documents do not touch
inventory accounts.

## 2. The gap

1. **A sale relieves no inventory and records no cost.** The invoice posts revenue, tax
   and the receivable. The goods left stock physically (the Sale Challan writes a
   `StockLedger` OUT row) but the ledger still carries their cost inside
   `Finished goods stock` (1230). Profit is therefore overstated by the cost of
   everything sold, and the inventory account only ever grows.
2. **A write-off relieves no inventory.** `POST /api/inventory/compliance/write-off`
   reduces `InventoryEntry` and writes a `StockLedger` OUT row, and posts nothing. The
   loss never reaches the P&L.
3. **Two profit figures.** `routes/sales/salesIntelligence.js#/margin-report` used to
   compute its own cost as `purchaseRate || rate || costPrice` averaged across every lot
   of a product, ignoring `purchaseRateBasis`. That was retired: the report now costs
   through `cogsService.productCostIndex`. The second figure was the dashboard's
   "Estimated invoice margin", priced in the client from purchase rates held on the sale
   invoices; it was removed in E4. Profit is now read in one place only — see
   "Where profit is read" below.
4. **A GRN exists, and it creates stock before the invoice.** This section used to claim
   that there was no GRN model, route or posting. That was wrong.
   `models/GoodsReceivedNote.js` exists and is written by
   `routes/procurement/purchaseOrders.js` (gate entry), and read by
   `routes/manufacturing/quarantine.js` and `routes/manufacturing/rawMaterials.js`.
   Re-analysed against the code:

   - **Does a GRN create stock before the invoice?** Yes. The gate-entry handler writes
     `RawMaterialEntry` rows at `qcStatus: 'under_test'` (or increments `InventoryEntry`
     for products) and a `StockLedger` IN row at the purchase order's `unitPrice`. It
     posts no journal.
   - **What does the ledger show between receipt and invoice?** Nothing for those goods.
     The stock ledger holds the quantity; the accounting ledger holds neither the asset
     nor the liability. The gap is the value of goods received but not billed, and if the
     invoice never arrives the stock sits in no ledger at all.
   - **The rate can differ.** The GRN records the PO rate; the invoice debits stock at the
     invoice rate. Production issues consume the entry's rate, so material cost in the
     ledger follows the invoice only when the two agree.

   The GRNI option, if a receipt posting is ever wanted: the GRN posts Dr stock / Cr a
   `GRNI clearing` liability at the PO rate, and the purchase invoice debits GRNI instead
   of stock, with any difference on a purchase-price-variance account. That needs a new
   liability account, a rule for which rate wins, and a policy for a GRN that is never
   invoiced. **Not implemented in this phase.** The purchase invoice remains the document
   of record. The production-side consequences are in
   `docs/LEDGER_PRODUCTION_DESIGN.md` section 8.

## 3. Options for the cost of an issued lot

| Option | Data it needs | Fit today |
| --- | --- | --- |
| **Lot cost** (the rate recorded on the lot that was actually issued) | `InventoryEntry.purchaseRate` + `purchaseRateBasis`, copied onto the Challan item at posting | Available, exact, already persisted on the dispatch document |
| Weighted average over `StockLedger` | A running cost pool per product/warehouse | Not maintained; would need a new pool document and a rebuild for history |
| FIFO layers | Cost layers with remaining quantity per layer | Not maintained; every OUT would need layer consumption |

**Recommended and implemented: lot cost.** The Challan already stores the exact lot it
issued (`inventoryEntryId`) and that lot's rate and unit basis, so the cost of a dispatch
is a fact, not an estimate. It is also the only option whose history can be reconstructed
without inventing numbers for past movements.

Costing rules, in `server/services/cogsService.js#lineCostMinor`:

- A rate is used only when `purchaseRateBasis` is `per_box` or `per_piece`. `unknown`
  means the lot was never priced; it is **never** guessed from a selling price, an MRP or
  another lot.
- `per_box` costs `rate × boxes`; `per_piece` costs `rate × packing × boxes`.
- The rate is held in ten-thousandths of a paisa and the line total is rounded once, so
  every journal line is an integer number of paise and a journal is the exact sum of its
  lines. No rounding line is needed.
- A line that cannot be costed is excluded from the journal and reported in
  `uncosted`, which the shadow report counts. A partly costed document posts the part it
  knows.

## 4. Journals this design adds

All three are flag-gated and idempotent on `(sourceType, sourceId)`, and respect the
period lock.

| Event | Debit | Credit | Source type |
| --- | --- | --- | --- |
| Sale Challan posted (`challanType: 'sale'`) | Cost of goods sold (5040) | Finished goods stock (1230) | `challan_cogs` |
| Sales return posted | Finished goods stock (1230) | Cost of goods sold (5040) | `sales_return_cogs` |
| Stock write-off | Stock written off (5050) | Finished goods stock (1230) | `write_off_cogs` |

Notes:

- Transfers (`transfer`, `production_transfer`) post nothing: the goods stay inside the
  firm, so no value leaves the inventory account. That is also why the cost follows the
  *dispatch*, not the invoice: an invoice can be raised later, or never, while the goods
  have already left.
- The credit goes to `Finished goods stock` because a sale challan issues finished
  products. If a sale ever issues raw or packing material, the bucket must follow the
  product's type; that needs a product-level material classification the model does not
  have today (see question 4).
- A write-off's reason is written into the narration. The journal cannot be edited; a
  correction is a reversal.
- Two new accounts are added to `migrations/chartOfAccounts.js`: `5040 Cost of goods
  sold` and `5050 Stock written off`, both under the `5000 Cost of materials` group.

## 5. Shadow mode

With the flag off, nothing is written. `GET /api/accounting/cogs/shadow-report?from&to`
reads the posted sale Challans and sales returns in the window and reports, per document,
what would have been posted, what it would have cost, and which lines could not be
costed. `GET /api/accounting/cogs/status` reports the flag.

The report is computed from the documents rather than from a stored projection, so it can
never go stale or disagree with the documents. The report caps at 500 documents per side
and says so (`truncated`), so a wide window is visibly partial rather than silently cut.

## 6. Rounding policy

`ledgerService.toMinor` converts rupees to paise by shifting the decimal on the number's
shortest round-trip text and rounding half up, so `1.005` becomes 101 paise. The previous
`Math.round(value * 100)` produced 100 because `1.005 * 100` is `100.49999999999999` in
binary. Amounts are never summed in rupees: each document is converted once, and the
posting service parks any residue on `Rounding differences`.

## 7. Decisions the accountant must confirm

1. **Costing method.** Lot cost from the issued lot, with uncosted lots left out of the
   ledger and reported, rather than a weighted average or FIFO.
2. **Accounts.** Cost of goods sold 5040 and Stock written off 5050, both under Cost of
   materials; the credit side is the same stock account the purchase debited.
3. **Opening inventory valuation.** The inventory account currently holds whatever the
   purchase invoices debited minus nothing. Before the flag goes on, the opening
   inventory value must be agreed and, if it differs, corrected through an opening
   balance journal — not by a COGS posting.
4. **Material classification on a sale.** Today every sale dispatch is credited to
   finished goods. If the firm sells raw or packing material, either a product-level
   material type is added, or those sales are accepted as finished-goods relief.
5. **Write-off reasons.** Which reason codes may be used, and whether a write-off above a
   value threshold needs a second approver (the Decision engine can hold that later).

## 7a. Where profit is read (decided in E4)

The platform now states one profit figure, and it is the accounting statement:

| Surface | What it shows | Cost basis |
|---|---|---|
| Accounting → Profit & loss | `GET /api/accounting/profit-and-loss` | Posted journals, once the costing postings are on |
| Accounting → Cost of sales | `GET /api/accounting/cogs/summary` | The ledger when `LEDGER_COGS_ENABLED` is on, the shadow projection when it is off |
| Sales intelligence → Margin report | `GET /api/sales/margin-report` | `cogsService.productCostIndex`, uncosted lines counted |
| Dashboard | Revenue, collections, receivables, payables, stock value | No profit figure |

The dashboard's "Estimated invoice margin" tile was removed. It priced cost of sales in
the client from purchase rates held on the sale invoices — a second policy that could not
agree with the ledger by construction, and that priced a missing rate at zero. The tile's
own helper text said "not reconciled to stock ledger".

What the dashboard still estimates is stock value ("Net purchase-cost estimate":
finalized purchase invoices less `getFinalizedSalesCostEstimate`). That is an inventory
valuation, not a profit figure, and it keeps its limitation text. The AI analytics
endpoint keeps answering `422 METRIC_NOT_GOVERNED` to profit questions, which is the same
policy stated for a surface that cannot show a number.

## 8. What is deliberately not done

- GRN postings and a GRNI clearing account: a GRN does exist and does create stock before
  the invoice (section 2.4); posting it needs the clearing liability and the rate rule.
- Weighted average and FIFO: the cost pools they need are not maintained.
- Back-posting COGS for historical dispatches: those challans carry their lot rate, so a
  backfill is possible, but it would restate closed periods. That is an accountant
  decision, not a migration to run unasked.
- Costing of production batches (labour and overhead absorbed into finished goods): the
  production receipt moves stock at the source lot's rate. Absorbing labour and overhead
  needs a batch cost sheet and is a separate design.
