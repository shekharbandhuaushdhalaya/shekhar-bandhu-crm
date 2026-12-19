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

## The migration, and the order it has to happen in

`minReorder` is in pieces — confirmed by the firm — so pieces is the answer, and the reorder rule
was right all along.

**Done in this change:**

- **Readers.** The four low-stock readers no longer read the cache. The compliance dashboard,
  analytics, the nightly notification and the digest all go through `lowStockProducts()`, which
  counts approved and market-released lots in pieces — the same definition the reorder rule uses.
  There is now one low-stock answer in the system, and it does not depend on the cache at all.
- **Writers.** All eight now move the cache through `applyProductStockDelta({ boxes, packing })`,
  which converts to pieces. A delta that cannot be converted — a lot with no packing size, such as
  a GRN slot with `packing: 0` and a product with no packing — is **not applied**, because a cache
  that cannot be computed must not be written. The negative guard now compares pieces with pieces.

**The deploy order, because the cache and the code must agree at the same moment:**

1. `npm run audit:stock-level` — read the verdict summary. Most products should say `boxes`; a
   large `neither` group means a writer that has not been found.
2. `npm run audit:stock-level -- --apply` — sets every convertible product's cache to pieces. Run
   this as a migration step *before* the new code takes traffic: the old writers only `$inc` and
   guard on `>= -qty`, so a pieces cache does not upset them for the few minutes it takes.
3. Deploy. New writes are pieces from the first request.
4. `npm run audit:stock-level` again — the drift list should be empty apart from products that were
   skipped for unknown packing.

**What is left.** `stockLevel` is now a cache with one writer, which is the best a denormalised
total can be. The next step is to retire it: every reader that matters already computes from the
lots, so the field survives only for display. Deleting a field that screens read is a small change
once those screens are pointed at `lowStockProducts()`/`stockLevelAudit()`.

## Numbers

Server suite **2218 pass in 373 suites** (W15: 2206 in 372). Twelve new tests on the audit and the
repair, including the two cases that matter: a lot with unknown packing is reported as ambiguous
rather than counted as zero, and lots with different packing sizes are reported in both units so
the box figure cannot be mistaken for a total.
