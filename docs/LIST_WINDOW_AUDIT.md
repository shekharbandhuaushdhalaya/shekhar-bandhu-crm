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

**24 sites, 3 of them unbounded.** The other 21 are a single document, a period, a capped queue, a
curated table that does not grow with usage, or a read whose domain already sends a page and a limit
(`getChallans`, `getPartyPayments`) — the audit reads the argument list, not the request, so those
four are flagged and ruled on below.

The larger finding: the conversion Batch E expected is mostly unnecessary. Where a list really
is unbounded, the screens already virtualise (`FlatList`) or page (`DataTable`) — `payments`,
`orders`, `leads`, `contacts`, `quotations`, `purchase-requisitions`, `stockmovements`, `grn`,
`credit-notes`, `inventorydispatch` all pass a page and a limit today. What is left is not a
rendering problem. It is a **read** problem: five places ask the server for every row and then
render a summary of it. The dashboard is now answered entirely by the server: `GET /dashboard/summary`
returns the counts, the party balances, the low-stock rows and the challan total, and
`GET /dashboard/financials` returns the period revenue, the financial-year monthly series and the
stock-value estimate. The screen no longer receives an invoice book at all.

## Unbounded — ask the server for a window

| File | Read | Why it grows | Fix |
| --- | --- | --- | --- |
| `admin-crm/app/index.tsx` | `getCampaigns()`, `getFinishedGoodsExpiryAlerts(expiryAlertDays)` | Both return the whole register; neither is windowed by their endpoints | Give each a windowed endpoint, as `/dashboard/financials` did for the invoice books (the reads are gated behind their own tabs, so they no longer block the first paint) |
| `admin-crm/screens/integrated/RouteScreen_rbac.tsx` | `getUsers()` | Every user account | Page the user table |
| `admin-crm/screens/integrated/RouteScreen_salescrm.tsx` | `getUsers()` | Same read, to label a picker | Reuse the paged user list or a search endpoint |

## Bounded — leave alone

| File | Read | Why it is bounded |
| --- | --- | --- |
| `admin-crm/app/accounts/index.tsx` | `getGstFilingStatus(month, 'gstr3b')` | One period |
| `admin-crm/features/parties/customers/modals/CustomerLedgerModal.tsx` | `getSaleInvoices(name, 'all', 1, 200)`, `getPartyPayments(id, 'Customer')`, `getChallans('', mode, customerId)` | The invoice read now asks for a window and says so in the statement banner; `getPartyPayments` answers `{ items, total, truncated }` and `getChallans` pins `page=1&limit=200` inside its domain, so both are capped by the request rather than by the argument list |
| `admin-crm/features/parties/vendors/modals/VendorLedgerModal.tsx` | Same, on the vendor side | Same |
| `admin-crm/screens/integrated/RouteScreen_stocktakes.tsx` | `getStocktakes({ status, page: 1, limit: 50 })` | The route validates the window and answers `{ items, total }`; the screen keeps its status filter inside it |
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

1. The five compliance registers had been next after the doctor's call history, which is now
   paged: `GET /doctors/:id/calls` takes a window and answers the doctor's whole history in a
   `summary`, so the tiles still say "Calls: 120" while the screen has read 50 rows. The
   dashboard's invoice books are answered by `GET /dashboard/financials` as of the last pass;
   what remains there is a read of `getCampaigns()` and `getFinishedGoodsExpiryAlerts()`, both
   gated behind their own tabs.
2. The two ledger modals — the date range control already exists on screen; the request does
   not use it.
3. `getUsers()` in `RouteScreen_rbac` and `RouteScreen_salescrm` — the last two reads that ask
   for every row. Both want one paged user list with a `search`, since the CRM one feeds a picker.
4. The dashboard's `getCampaigns()` and `getFinishedGoodsExpiryAlerts()`, each gated behind its
   own tab, so neither blocks the first paint.

Nothing here is a `FlatList` conversion. If a screen must show many rows at once after the read
is bounded, that is a rendering decision for that screen, not a programme-wide one.
