# List window audit

Batch E of `docs/UI_MINIMALISATION_ROADMAP.md` said: convert the lists whose row count is
unbounded, and leave bounded ones alone. This is what that sentence means after measuring
the tree.

Reproduce: `node admin-crm/scripts/list-window-audit.cjs`. The table below is a contract in both
directions: `admin-crm/tests/listWindowAudit.test.cjs` fails when a row stops being flagged, so
fixing a site means removing its row in the same commit. The script reports every file that
renders inside a `ScrollView` (no `FlatList`, no `DataTable`) and calls a read without naming a
window — no page, no limit, no date range, no filter argument.

That flag is a question, not a verdict: `getDoctor(id)` and `getGstReturn('gstr1', month, year)`
also arrive with no "window" in the argument list, and both are bounded by construction. Each
row below carries the verdict, so a reader can check the reasoning rather than trust a count.

## What the audit found

**24 sites, none of them unbounded.** Each is a single document, a period, a capped queue, a
curated table that does not grow with usage, a summary the server aggregates, or a read whose
domain already sends a page and a limit (`getChallans`, `getPartyPayments`) — the audit reads the
argument list, not the request, so those four are flagged and ruled on below.

The larger finding: the conversion Batch E expected is mostly unnecessary. Where a list really
is unbounded, the screens already virtualise (`FlatList`) or page (`DataTable`) — `payments`,
`orders`, `leads`, `contacts`, `quotations`, `purchase-requisitions`, `stockmovements`, `grn`,
`credit-notes`, `inventorydispatch` all pass a page and a limit today. What was left was not a
rendering problem but a **read** problem: five places asked the server for every row and then
rendered a summary of it. All five are gone. The dashboard is answered entirely by the server:
`GET /dashboard/summary` returns the counts, the party balances, the low-stock rows and the challan
total, `GET /dashboard/financials` returns the period revenue, the financial-year monthly series
and the stock-value estimate, and the marketing tab reads one page of campaigns with the firm-wide
totals beside it. The screen no longer receives an invoice book or a campaign book at all.

## Unbounded — ask the server for a window

None. The last one, the dashboard's campaign tab, now pages its table and takes its tiles from two
answers that are already summaries: `GET /campaigns?page=1&limit=50` carries `totals` (campaign
count, budget and spend, summed in the database over the same filter) so the budget and spend
tiles stay firm-wide, and `GET /campaigns/analytics` supplies revenue, leads and the per-channel
block. The analytics answer needs `campaign:analytics`, so the tab reads it only when the viewer
holds that permission and otherwise says so; a `campaign:view` holder never saw those figures
before either, because the list route strips `analytics` from every row.

The two expiry registers this file used to list are fixed: `GET /inventory-entries/expiry-alerts`
groups the counts per bucket in the database and returns the 200 soonest-expiring batches with
`total`/`expiredCount`/`expiringSoonCount` beside them, and the dashboard card prints "Newest 200 of
N batches" when the window is smaller than the register; `GET /raw-materials/expiry-alerts` now
goes through `readListWindow`/`sendList` (500 by default, `X-Total-Count` on every answer, an
envelope when a page is asked for).

## Bounded — leave alone

| File | Read | Why it is bounded |
| --- | --- | --- |
| `admin-crm/app/index.tsx` | `getStats()`, `getDashboardSummary()`, `getDashboardFinancials(salesDateRange, chartFy)`, `getCampaignAnalytics()`, `getFinishedGoodsExpiryAlerts(expiryAlertDays)` | Each answers a summary rather than a register: counts and balances, one period's revenue series, one `$group` over the campaign book (plus 20 platform rows), and a 200-row expiry window with its own totals. The campaign *list* the tab prints is paged (`1, 50`) and its totals travel in the page envelope. |
| `admin-crm/app/accounts/index.tsx` | `getGstFilingStatus(month, 'gstr3b')` | One period |
| `admin-crm/features/parties/customers/modals/CustomerLedgerModal.tsx` | `getSaleInvoices(name, 'all', 1, 200)`, `getPartyPayments(id, 'Customer')`, `getChallans('', mode, customerId)` | The invoice read now asks for a window and says so in the statement banner; `getPartyPayments` answers `{ items, total, truncated }` and `getChallans` pins `page=1&limit=200` inside its domain, so both are capped by the request rather than by the argument list |
| `admin-crm/features/parties/vendors/modals/VendorLedgerModal.tsx` | Same, on the vendor side | Same |
| `admin-crm/screens/integrated/RouteScreen_stocktakes.tsx` | `getStocktakes({ status, page: 1, limit: 50 })` | The route validates the window and answers `{ items, total }`; the screen keeps its status filter inside it |
| `admin-crm/screens/integrated/RouteScreen_rbac.tsx` | `getUsers()` | `GET /auth/users` caps at `MAX_USERS_PER_FIRM` (1,000) before it answers, so this is a licence-seat master with a ceiling, not a register that grows with every transaction. The RBAC table wants a page for readability; the CRM picker and the MR hierarchy tree need the whole list. Page it when a firm's seat count makes 1,000 a real number, and add `search` then — paging now would break the two consumers for no correctness gain. |
| `admin-crm/screens/integrated/RouteScreen_salescrm.tsx` | `getUsers()` | `GET /auth/users` caps at `MAX_USERS_PER_FIRM` (1,000) before it answers, so this is a licence-seat master with a ceiling, not a register that grows with every transaction. The RBAC table wants a page for readability; the CRM picker and the MR hierarchy tree need the whole list. Page it when a firm's seat count makes 1,000 a real number, and add `search` then — paging now would break the two consumers for no correctness gain. |
| `admin-crm/app/ai-analytics/index.tsx` | `getSystemSettings()` | One settings document |
| `admin-crm/screens/integrated/RouteScreen_incoming-qc.tsx` | `getRawMaterials(undefined, true, search, 1, 50)` | The material picker in the specification form is a `SearchableSelect` over a 50-row page, and the typed name goes to the server as `search`; the screen no longer loads the master at all. The audit still flags it because `1` and `50` are positional literals, not named arguments |
| `admin-crm/screens/integrated/RouteScreen_erasureRequests.tsx` | `getErasureRequests()` | The route caps the queue at 200 and sorts newest first; a request older than the newest 200 is still reachable by id |
| `admin-crm/app/approval-centre/index.tsx` | `getWorkspaceApprovalSummary()` | A server-computed summary |
| `admin-crm/app/approval-centre/policies.tsx` | `getDecisionPolicies()` | A curated policy table |
| `admin-crm/app/automation/index.tsx` | `getAutomationRules()` | A curated rule table |
| `admin-crm/screens/integrated/RouteScreen_compliance.tsx` | `getManufacturingEquipment()` | The equipment roster is a firm's machines — dozens, not thousands. The five growing registers beside it now ask for a page of 50 and take their counts from the response |
| `admin-crm/app/mr/doctors/[id].tsx` | `getDoctor(id)` | One document; the call history beside it now asks for a page of 50 and takes the doctor's totals from the response |
| `admin-crm/app/mr/visits/index.tsx` | `getMrVisits(mrId, today, today)` | One day |
| `admin-crm/app/purchase-requisitions/index.tsx` | `getSupplierQuotations(requisitionId)` | One requisition |
| `admin-crm/features/compliance/SmsTemplateRegister.tsx` | `getSmsTemplates()` | A curated template table |
| `admin-crm/features/inventories/modals/StockLedgerModal.tsx` | `getStockLedger(product, warehouse, packing, vendor, from, to)` | Product, warehouse and date range |
| `admin-crm/features/payments/runs/PaymentRunDetailModal.tsx` | `getPaymentRun(runId)`, `getPaymentRunAdvice(runId)` | One run |
| `admin-crm/features/payments/runs/VendorTdsModal.tsx` | `getVendorTds({ financialYear })` | One vendor, one year |
| `admin-crm/screens/integrated/RouteScreen_doctors.tsx` | `getDoctorSampleROI(doctorId)` | One doctor |
| `admin-crm/screens/integrated/RouteScreen_gst-returns.tsx` | `getGstReturn(kind, month, year)`, `getGstFilingStatus(period, view)` | One period |
| `admin-crm/screens/integrated/RouteScreen_licences.tsx` | `getDrugLicences()` | A handful of licences per firm |
| `admin-crm/screens/integrated/RouteScreen_profile.tsx` | `getSystemSettings()`, `getManufacturingUnits()`, `getFirms()`, `getSocialAccounts()` | Settings and small masters |

## Fixed by this change

`app/index.tsx` no longer reads the contact, product, customer, vendor, challan or consolidated
inventory collections. `GET /api/dashboard/summary` answers the five counts, the party balances
(one `$sum` over `regularBalance + cashBalance`), and at most 20 low-stock rows, each block only
for a caller holding the permission the screen gates it with. The invoice books stay for now:
the revenue KPI and the monthly chart are computed from them.

`admin-crm/screens/integrated/RouteScreen_incoming-qc.tsx` read the whole raw-material master on
every visit to fill a chip row of material names in a dialog that creates one specification. The
chip row is now a `SearchableSelect` that asks for 50 rows at a time with the typed name attached,
so the screen's load no longer touches the master and a firm with 600 materials can still pick the
600th.

`admin-crm/screens/integrated/RouteScreen_sample-conversions.tsx` paged its list onto
`useRetainedList`, and `GET /api/sample-conversions` now answers a window plus `total`. The four
numbers on the summary bar moved into one `$group` over the filter, so the conversion rate stays
"25 of 80" while page one draws two rows; a rate computed from the page would have changed as the
reader scrolled. `docs/LIST_WINDOW_AUDIT.md`'s own count fell from 25 sites to 24.

`admin-crm/app/mr/doctors/[id].tsx` asked for a doctor's call history and then counted it: the tiles
summed whatever page the endpoint returned, so "Calls: 200" meant "we stopped at 200". `GET
/api/doctors/:id/calls` now takes a page and answers the doctor's whole history in a `summary`, and
the screen reads 50 visits at a time with a "Load more" that says how many of how many.

`admin-crm/screens/integrated/RouteScreen_compliance.tsx` read five registers in full — and the
recalls endpoint answered with the whole table, the one register on a hot collection with no
`limit()` at all. All four growing registers now take a page and report a total (`readListWindow`
and `sendList`, so an unpaged caller still receives the array it used to, capped as before), and
the screen asks for 50 rows of each and prints the register's own count on its card. The modal says
"Newest 50 of 412 records" when there is more, rather than implying the register ends there.

`admin-crm/features/payments/PaymentModals.tsx` loaded the entire customer or vendor master to
fill a picker that shows eight rows, and did it again on every open. It now asks for a page of
50 with the typed name attached, and reads the one pinned party by id when a caller passes
`fixedPartyId`. This is the only site where the defect was unambiguous enough to fix without a
product decision.

## Order of work

1. Done: the doctor's call history (`GET /doctors/:id/calls` answers a page plus the whole
   history's `summary`), the five compliance registers (`readListWindow`/`sendList`), and both
   expiry registers (counted in the database, windowed `find`).
2. Done: the dashboard's invoice books (`GET /dashboard/financials`).
3. The dashboard's marketing tab — read `GET /campaigns/analytics` for the tiles and a page of
   campaigns for the table. The only read left in this file that is both unbounded and summed.
4. The two ledger modals — the date range control already exists on screen; the request does
   not use it. Not a register read; a period the client knows and does not send.

Nothing here is a `FlatList` conversion. If a screen must show many rows at once after the read
is bounded, that is a rendering decision for that screen, not a programme-wide one.
