# What is left, and the exact change each item needs

`docs/PROFESSIONALISATION.md` holds the roadmap; five items landed in the P14–P17 stack. This
document is the handover for the three that remain, with the measurements as they stood when it was
written, the file each change touches, and the reason the change is that size. It exists so the work
does not have to be re-derived from a grep.

Reproduce the numbers:

```bash
node admin-crm/scripts/list-window-audit.cjs            # 26 screens, 10 unbounded reads
grep -rho "\.\.\.Semibold" admin-crm --include=*.tsx --include=*.ts | wc -l   # 590 weight spreads
```

## P-12 — the ten unbounded reads

The rendering half of this item is already done: the audit found that every list which really grows
is virtualised (`FlatList`) or paged (`DataTable`). What remains is ten **reads** that ask for every
row and then render a summary. They are cheap individually and independent of each other, which is
why this item can be finished in slices rather than one sweep.

### Server already pages; the client does not pass it (small, safe)

| Screen | Today | Change |
|---|---|---|
| `screens/integrated/RouteScreen_stocktakes.tsx` | `getStocktakes({ status })` | Add `page`/`limit` to `getStocktakes` in `utils/api/domains/inventory.ts`; the route already validates `page`/`limit` (`routes/inventory/stocktakes.js:28`) and answers `{ items, total }` when they are present. Screen passes `1, 50` and keeps its status filter. |
| `screens/integrated/RouteScreen_sample-conversions.tsx` | `getSampleConversions({ status })` | Same shape in `utils/api/domains/fieldforce.ts`; confirm `routes/crm/sampleConversions.js` validates `page`/`limit` before relying on it. |
| `features/parties/customers/modals/CustomerLedgerModal.tsx` | `getSaleInvoices(name)` | The domain already takes `(search, mode, page, limit)`. Pass `1, LEDGER_PAGE_SIZE`. The modal has a date range control that still needs sending; that part is a **server** change (`GET /invoices/sales` accepts no `from`/`to` today). |
| `features/parties/vendors/modals/VendorLedgerModal.tsx` | `getPurchaseInvoices(name)` | Same, on the purchase side. |

### Server needs a window (medium, one route each)

| Screen | Read | Route work |
|---|---|---|
| `screens/integrated/RouteScreen_rbac.tsx` | `getUsers()` | `GET /users` returns the firm's full list. Add `page`/`limit` in the style of `routes/inventory/stocktakes.js` (`allowedQueryKeys`, `hasPagination`, `{ items, total }`), keeping the unpaged shape for the pickers that need every active user. |
| `screens/integrated/RouteScreen_salescrm.tsx` | `getUsers()` | Reuse the paged list, or a `search` endpoint: this call labels a picker, so the right answer is a search, not a page. |
| `screens/integrated/RouteScreen_compliance.tsx` | `getManufacturingDeviations()`, `getStabilityStudies()`, `getRecalls()`, `getVendorQualifications()`, `getQualitySpecifications()`, `getManufacturingEquipment()`, `getWarehouses()` | Five registers that only grow. Each is a `GET` that returns every row with no `limit()` — the same pagination shape, five times. `getWarehouses` is a small master and belongs in the audit document as bounded instead. |
| `screens/integrated/RouteScreen_incoming-qc.tsx` | `getRawMaterials(undefined, true)` | The screen filters by name already; send the filter and a page. |
| `app/mr/doctors/[id].tsx` | `getDoctorCalls(id)` | One doctor's call history grows over time. Add `from`/`to` to `GET /doctors/:id/calls`; the screen already shows a recent window. |
| `app/index.tsx` | ten master reads used only as counts | A server-side dashboard aggregate (`GET /dashboard/summary`) that returns the counts. This is the only item here that removes reads rather than pages them, and it is the one with the most value: the landing screen currently pulls nine full collections to render nine numbers. |

### The ratchet

`admin-crm/tests/listWindowAudit.test.cjs` already fails when a flagged file is not in
`docs/LIST_WINDOW_AUDIT.md`. Complete it by parsing the document's tables so a row that stops being
flagged — because it was fixed — fails until it is removed. That turns the audit into a two-way
contract instead of an allowlist that only grows.

## P-08 — the design-system sweep

Measured on this tree: **590 `...Semibold` spreads across 140 files**, and 307 `...Typography.body`
plus 226 `...Typography.caption` compositions. The roadmap's original counts (406 style bodies,
389 weight spreads) were taken before the dialog and conformance phases landed; the shape is the
same, the size is larger than the item says.

1. **`constants/theme.ts`** gains `bodyStrong` and `captionStrong` (Inter 600, same size and line
   height as `body`/`caption`). This is the decision; everything after it is mechanical.
2. **`docs/UI_STANDARDS.md`**: the seven-role paragraph becomes nine. **This is an owner edit** —
   the roadmap records it rather than performing it, because it changes the house style.
3. **The replacement itself**, in this order, one commit per rule so a reviewer can read the diff:
   - `{...Typography.body, fontWeight: '600'}` → `Typography.bodyStrong`
   - `{...Typography.caption, fontWeight: '600'}` → `Typography.captionStrong`
   - the same two with `fontFamily: Semibold` instead of `fontWeight`
   - the remaining hand-composed pairs go to `docs/UI_STANDARDS.md`'s table for a human decision.
4. **The ratchets**: `scripts/ui-conformance.cjs` currently counts the deviations. Add
   `weight-spread` and `style-body-two-names` rules so the count can only fall, and set both to 0
   when the sweep lands.

The sweep is 400-plus files of string replacement, and each replacement needs someone to look at the
rendered screen once. That is why it is a separate PR with no behaviour change: if it is ever
reviewed only by a compiler, it will quietly change a heading's weight somewhere.

## P-02 — one end-to-end flow

No Detox, Maestro, Playwright or Cypress exists. The plan of record is Maestro against the Expo web
export that CI already builds for the bundle budget, so the flow costs no second build.

```text
.maestro/01-sale-to-pnl.yaml
  launchApp → login (seeded admin) → Sales → New invoice → pick party and product
  → save → verify invoice number on the list → dispatch → mark dispatched
  → Payments → receive against the invoice → verify status paid
  → Reports → P&L → verify the invoice's amount appears in revenue
```

Requirements for it to be honest: `npm run reset:dev` before the run so the numbers are known; the
flow asserts text, not screenshots, because a screenshot test on a moving font build is a coin flip;
the job is required, not `continue-on-error`; and it runs on the web export rather than a device
because the device is what the export approximates and the export is what ships to Vercel.

Open question the next session must answer first: whether Maestro's web support can drive the export
in CI, or whether Playwright is the honest tool for a React Native Web app — the flow is identical,
the driver is not, and choosing wrong costs a rewrite of the assertions.

## What this plan does not claim

Nothing here is done. The five items in P14–P17 are; these three are the remainder, and each has a
size that matches its line count rather than its ambition.
