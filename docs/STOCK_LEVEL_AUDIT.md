# `Product.stockLevel`: the audit

One field, written by eight paths, read by eleven. The question was which unit it holds. The
answer is boxes — consistently, by every writer — while three readers compare it against
`minReorder` as though it were pieces. This document is the evidence, and the recommendation.

## Every writer, and its unit

| Where | What it adds | Unit |
| --- | --- | --- |
| `routes/inventory/inventory-entries.js:242` | stock receipt | `qtyBoxes` — boxes |
| `routes/inventory/inventory-entries.js:279` | manual adjustment | delta in boxes |
| `routes/inventory/compliance.js:108` | damaged/expired write-off | `qtyBoxes` — boxes |
| `routes/procurement/purchaseOrders.js:490` | GRN accepted quantity | boxes (the slot has `packing: 0`) |
| `services/challanInventoryService.js:310` | challan transfer / sale | boxes |
| `services/challanInventoryService.js:400` | sale reversal | boxes |
| `services/challanInventoryService.js:519` | production received | boxes |
| `services/stockDisposal.js:54` | disposal write-off | boxes |

All eight agree. That is the good news: the field is not random, it is boxes everywhere.

## Every reader, and the unit it assumes

| Where | Assumes | Consistent with the writers? |
| --- | --- | --- |
| `services/rules/reorder.js` (`productStock`) | pieces, and **ignores `stockLevel` entirely** — it sums `InventoryEntry` | yes, by not reading the field |
| `routes/inventory/inventories.js:319` (reorder alerts) | pieces, overrides `stockLevel` with `productStock` | yes, same reason |
| `routes/inventory/compliance.js:144` | `$expr: { $lte: ['$stockLevel', '$minReorder'] }` | **no** — boxes against `minReorder` |
| `routes/analytics/analytics.js:746` | same `$expr` | **no** |
| `routes/system/notifications.js:67` | same `$expr` | **no** |
| `services/digestService.js:29` | `stockLevel <= 10`, a literal | **no** — a box count against a fixed number |
| `routes/analytics/customReports.js:72`, `routes/manufacturing/rawMaterials.js:214`, `routes/inventory/products.js` | display only | n/a |

So the firm has two low-stock answers that disagree: the reorder rule and the inventory alerts
say one thing (pieces, from the lots), while the compliance dashboard, analytics and the nightly
notification say another (boxes, from the cache). For a product packed ten to a box, those
answers differ by a factor of ten.

## Why boxes cannot be the answer

`InventoryEntry` records boxes with a per-lot `packing` size. A product's lots may carry
different packing sizes — two boxes of ten and three boxes of four is five boxes but thirty-two
pieces. Summing boxes across such lots is adding unlike things. Pieces are the only unit that
sums; that is why `baseQtyOf` exists and why the reorder rule already works in pieces.

## What was built

`services/productStockService.js`, with three parts:

- **`stockLevelAudit()`** — for each product: what the cache says, what the lots hold in boxes and
  in pieces, and a verdict (`pieces`, `boxes`, `neither`, `same`, `ambiguous`). It does not
  assume; it measures, so the migration decision rests on what the data actually contains.
- **`repairStockLevels({ apply })`** — rewrites the cache to the canonical figure (sum of lots in
  pieces). Dry run by default. A product with a lot of unknown packing is **skipped**, never
  zeroed.
- **Route** `GET /api/inventory/stock-level-audit` (`inventory:view`) and
  `POST /api/inventory/stock-level-audit/repair` (`inventory:edit`, `apply` required).
- **CLI** `npm run audit:stock-level [-- --apply]`.

## What this does not do

It does not change a single writer. Flipping the eight writers to pieces in the same commit as
the audit would make the audit's own findings unverifiable: after the flip there is no way to
tell drift caused by the flip from drift that was already there.

The order that stays honest:

1. Run the audit against production data and read the verdict summary. If most products come back
   `boxes`, the field is what the code says and the repair is a unit conversion. If a large
   `neither` group appears, something wrote it that this audit has not found, and that is worth
   knowing before anything is rewritten.
2. Repair (`--apply`), which sets the cache to the lots in pieces. After this the cache agrees with
   the reorder rule and the alerts.
3. Only then flip the eight writers to pieces, one at a time, with the reconciliation report
   (`utils/inventoryReconciliation.js`) run after each — it compares slots against the ledger and
   will show a unit mistake immediately.
4. Retire the cache, or keep it as a cache with a single writer. Eight call sites each maintaining
   a denormalised total is how the field drifted in the first place.

## Numbers

Server suite **2218 pass in 373 suites** (W15: 2206 in 372). Twelve new tests on the audit and the
repair, including the two cases that matter: a lot with unknown packing is reported as ambiguous
rather than counted as zero, and lots with different packing sizes are reported in both units so
the box figure cannot be mistaken for a total.
