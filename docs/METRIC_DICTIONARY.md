# Analytics Metric Dictionary

**Version:** 1.1.0  
**API:** `GET /api/analytics/metric-definitions`  
**Permission:** `analytics:query`

This dictionary records the current implemented definitions and their known limits. It is intentionally conservative: it does not label revenue as profit, mix currencies, or treat recommendations as posted business actions.

## Finalized sales invoice amount

- **Source:** `Invoice.amount`, `Invoice.currency`
- **Inclusion:** `type = sale`, `isFinalized = true`, status is neither `Cancelled` nor `cancelled`.
- **Calculation:** Sum invoice amount, grouped separately by invoice currency.
- **Unit:** Invoice currency; never sum INR, USD, EUR, AED or GBP together without an approved conversion policy.
- **Limitations:** This is finalized invoice amount, not profit or gross margin. Sales returns and credit notes are not netted into this measure. Foreign-currency values are not converted into INR.
- **Drilldown:** Sales invoices, subject to `invoice:view` / `report:view`.

## Next-month demand forecast

- **Source:** Finalized sale invoice item lines and product stock level.
- **Window:** Three most recently completed UTC calendar months; the current partial month is excluded.
- **Calculation:** Use positive persisted `items.boxes`; for legacy lines with no positive box count, derive boxes as `qty / packing` only when both values are positive. Divide total observed boxes by three and round up to a whole box.
- **Coverage:** Returns the count of months with observed sales and one of `no_sales_history`, `limited_history`, or `three_month_history`.
- **Unit:** Boxes.
- **Limitations:** A zero forecast with no sales history is not evidence of guaranteed zero future demand. Product `stockLevel` is compared as boxes, which still requires staging validation against physical stock-ledger semantics. Reorder quantity is advisory only; it does not create a purchase order or stock reservation.
- **Drilldown:** Reports / inventory planning, subject to `report:view`.

## Demand forecast backtest error

- **Source:** Finalized, non-cancelled sale invoice item lines.
- **Evaluation:** Rolling-origin evaluation across the three most recently completed UTC months. Each evaluation month uses only the three completed months immediately before it; the evaluation month itself is never included in its forecast.
- **Calculation:** Each historical forecast is the prior three-month box average rounded up to a whole box. MAE is mean absolute error in boxes. WAPE is total absolute error divided by total actual boxes. MAPE is the mean absolute percentage error for product-months with positive actual demand.
- **Coverage:** Returns evaluated product-month count and zero-actual product-month count. Zero-actual rows are excluded from MAPE; MAPE is null when no positive actual rows exist. WAPE is null when aggregate actual boxes are zero.
- **Unit:** Boxes for MAE; percent for WAPE and MAPE.
- **Limitations:** This is a rolling historical evaluation, not a guarantee of future accuracy. Only products with observed training demand or actual sales are included. Physical stock/box unit semantics still require staging validation.
- **Drilldown:** AI Analytics demand forecast backtest, subject to `report:view`.

## Net invoiced sales reconciliation (reconciled, not yet a governed KPI)

- **API:** `GET /api/finance/reports/net-sales-reconciliation?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD` (`report:view`; at least one date is required).
- **Source:** Finalized, non-cancelled sale `Invoice` records dated in the period; finalized customer `CreditNote` records dated in the period; posted `SalesReturn` records (`postedAt` in the period).
- **Calculation:** Per invoice currency, `grossInvoiced` less credit notes attributed to that currency. A credit note has no currency of its own, so it is attributed only through its linked, finalized sale invoice.
- **Returns:** A posted return that issued a credit note is counted once, through the credit note, and is reported as `returnsCoveredByCreditNote`. Returns are never subtracted separately.
- **Withheld, not estimated:** `netInvoiced` is `null` and `status` is `incomplete` when the ledger cannot be reconciled. Unlinked or unattributable credit notes withhold every currency; per-currency problems (credit against a cancelled or unfinalized invoice, an over-credited invoice, a posted credit-note return with no credit note, an invalid amount) withhold only that currency. Refund returns are listed under `returnsNotNetted` and also withhold the net, because the policy for netting refunds is unapproved.
- **Bounds:** A period with more than 20,000 records of any one kind returns HTTP 422 rather than a partial figure.
- **Period boundary:** Credits are matched by their own date, so a credit issued in the period against an earlier invoice is subtracted in the period and reported as `creditsAgainstPriorPeriodInvoices`.
- **Policy decisions needed from finance before this is published as a KPI:** (1) confirm `Invoice.amount` and `CreditNote.totalAmount` share the same tax and TCS basis; (2) decide whether refund-type returns reduce net sales; (3) approve crediting by credit-note date rather than by original invoice period.
- **Limitations:** Not profit, not receivables, and not a collections measure. Currencies are never converted. The report reads live data and has not been validated against a real firm's ledger in this environment.

## Measures deliberately not published as governed KPIs yet

- Gross margin, net profit, COGS and profitability: require approved cost allocation, return and expense semantics.
- Net sales after returns/credit notes: requires a reconciled, currency-aware linkage from returns and credits to finalized source invoices.
- Unified receivables across currencies: must remain grouped by currency and reconciled to authoritative payment allocations.
- Automated replenishment: blocked until stock-unit semantics, lead times, expiry/FEFO treatment and procurement-owner approval are validated.


## INR month-to-date sales change

- **Source:** Finalized sale invoices, grouped by `Invoice.currency`.
- **Comparison:** Current UTC month-to-date against the same elapsed calendar days of the previous UTC month.
- **Calculation:** `(current INR invoice amount - comparable previous INR invoice amount) / previous INR invoice amount × 100`.
- **Limitations:** The scalar percentage is INR-only. Other currencies remain separate. This is finalized invoice amount, not profit; returns and credit notes are not netted.

## Products at or below minimum reorder

- **Source:** `InventoryEntry` lots (approved and market-released) and `Product.minReorder`, through
  `services/productStockService#lowStockProducts` — the same helper the reorder rule, the compliance
  dashboard, the digest and `/inventories/alerts/reorder` use.
- **Calculation:** Sum each product's lots in pieces (`qtyBoxes × packing`); a product is at or below
  its reorder point when `pieces <= minReorder`. `Product.stockLevel` is not read: it is a cache and
  it drifted (see `docs/STOCK_LEVEL_AUDIT.md`).
- **Unit:** Pieces. `minReorder` is in pieces, which is why the demo dataset states it in packing sizes.
- **Limitations:** A lot whose packing size is unknown cannot be converted and is left out, so a
  product made only of such lots reads as zero.

## Completed batch yield anomaly

- **Source:** Completed `BatchProduction` records in the trailing 90 days.
- **Calculation:** For each batch with a positive planned quantity, compare its actual/planned yield percentage with the weighted yield of the other completed batches for the same product. Flag a drop greater than 15 percentage points.
- **Limitations:** A batch without another valid product baseline is not flagged. This is an operational signal, not a QC disposition or market-release decision.

## Customer order-frequency decline

- **Source:** `Order.customerId`, `Order.createdAt`, and `Order.status`.
- **Comparison:** Current UTC month-to-date against the previous three completed UTC calendar months.
- **Calculation:** Count customers with at least 1.5 average orders per prior month whose current order count is below 50% of that average; exclude cancelled orders.
- **Identity:** Prefer stable `customerId`; legacy records fall back to normalized email, phone or name.
- **Limitations:** This is an activity signal, not a churn prediction.
