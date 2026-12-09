# Analytics Metric Dictionary

**Version:** 1.0.0  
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

## Measures deliberately not published as governed KPIs yet

- Gross margin, net profit, COGS and profitability: require approved cost allocation, return and expense semantics.
- Net sales after returns/credit notes: requires a reconciled, currency-aware linkage from returns and credits to finalized source invoices.
- Unified receivables across currencies: must remain grouped by currency and reconciled to authoritative payment allocations.
- Automated replenishment: blocked until stock-unit semantics, lead times, expiry/FEFO treatment and procurement-owner approval are validated.
