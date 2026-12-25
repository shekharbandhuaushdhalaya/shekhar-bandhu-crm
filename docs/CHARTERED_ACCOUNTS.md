# Chartered accounts: what the books are allowed to say

The chart of accounts is seeded by `server/migrations/chartOfAccounts.js`. Posting never uses a
code directly: it resolves a **system key** to whatever code this firm's chart uses
(`codesFor` in `server/services/documentPostingService.js`), so renumbering an account in the
chart does not silently break a posting path. The code column below is the seeded default.

This document records, for each posting path, which accounts it touches and which flag decides
whether it posts at all. Anything not listed is not chartered: a posting path that needs a new
account is a change to this table and to `LEDGER_COVERAGE.md` first, and a decision for the
accountant, not a code change.

## 1. Posting paths and their accounts

| Posting path | Debit | Credit | Flag | Default |
|---|---|---|---|---|
| Sales invoice | `debtors` (1110) | `sales` (4010), `output_cgst`/`output_sgst`/`output_igst` (2021–2023), `rounding` (5360) | none — always posts | on |
| Payment received | `cash` (1010) / `bank` (1020) | `debtors` (1110) | none — always posts | on |
| General expense | the category's account, e.g. `marketing_expense` (5380) | `cash` (1010) / `bank` (1020) | none — always posts | on |
| Sales return | `sales_returns` (4020) | `debtors` (1110), output GST | none — always posts | on |
| Credit note | `sales_returns` (4020) | `debtors` (1110), output GST | none — always posts | on |
| Debit note | `debtors` (1110) | `sales_returns` (4020) | none — always posts | on |
| Goods received, not invoiced | `stock_raw_material` (1210) / `stock_packing_material` (1220) / `stock_finished_goods` (1230) | `grn_accrual` (2080) | `LEDGER_GRN_ACCRUAL_ENABLED` | off |
| Production completion | `stock_finished_goods` (1230) | `stock_raw_material` (1210), `stock_packing_material` (1220), `cost_labour` (5110), `cost_overhead` (5120) | `LEDGER_PRODUCTION_POSTING_ENABLED` | off |
| Cost of goods sold | `cost_of_goods_sold` (5040) | `stock_finished_goods` (1230) | `LEDGER_COGS_ENABLED` | off |
| Stock write-off | `stock_written_off` (5050) | `stock_finished_goods` (1230) | `LEDGER_COGS_ENABLED` | off |
| Stocktake variance | `stock_finished_goods` (1230) | `stock_written_off` (5050), or the reverse for a surplus | `LEDGER_STOCKTAKE_POSTING_ENABLED` | off |
| Campaign spend | `marketing_expense` (5380) | `cash` (1010) / `bank` (1020) | `LEDGER_CAMPAIGN_SPEND_POSTING_ENABLED` | off |
| MR incentive payout | `commission` (5220) | `cash` (1010) / `bank` (1020) | `LEDGER_MR_INCENTIVE_POSTING_ENABLED` | off |

## 2. Chartered but unused

These carry a system key or a seeded code and no posting path uses them yet. They are listed so
a future path does not invent a code:

1310 `tds_receivable`, 1320 `gateway_clearing`, 2030 `tds_payable`, 2040 `salary_payable`, 2050
`expense_payable`, 2060 `customer_advances`, 2070 `tcs_payable`, 3100 `retained_earnings`, 3200
`opening_balance_equity`, 4030 `other_income`, 4040 `discount_received`, 5010
`cost_raw_material`, 5020 `cost_packing_material`, 5030 `purchase_returns`, 5210
`freight_outward`, 5230 `field_expense`, 5240 `discount_allowed`, 5250 `bad_debts`, 5310
`salaries`, 5320 `rent`, 5330 `utilities`, 5340 `professional_fees`, 5350 `bank_charges`, 5370
`office_supplies`, 5390 `maintenance_expense`, 5400 `misc_expense`, 1235
`stock_work_in_progress`, 2010 `creditors`, 1301–1303 input GST.

## 3. What the flags do not change

- The document, the amount and the party are written whether the flag is on or off. A flag
  decides only whether a journal entry is written beside them.
- Reversal reverses a journal if one exists, and does nothing to the ledger if one does not. It
  never invents an entry.
- A flag gates future postings, not existing ones: turning it off does not un-post anything.

## 4. The three questions only the accountant can answer

1. Should production completion post, or should cost land only at sale (COGS)? The flags allow
   either; both are defensible, not both at once.
2. Should stocktake variance post to 5050 Stock written off, or to a dedicated variance account?
3. Should the MR incentive be expensed when the payout is recorded, or when it is paid?
