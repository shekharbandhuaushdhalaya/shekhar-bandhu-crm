# Tinted surfaces

A tinted surface is a card, panel, row or tile that carries a state as a background
wash. The reader has to decode the colour, the wash has to be right in both themes,
and the state disappears the moment the surface sits on a coloured parent. The
standard says the state belongs on a pill, an icon or a border instead
(`docs/UI_STANDARDS.md`), and `tinted-surface` in `scripts/ui-conformance.cjs`
counts every wash so the number can only fall.

## Where the number stands

Measured with the rule itself, `node scripts/ui-conformance.cjs`:

| Scope | Before | After |
|---|---:|---:|
| `app/` + `features/` + `screens/` (the rule's scope) | 214 | 158 |
| including `components/` | 228 | 170 |

158 sites remain across 57 files. 88 of them are named style keys; the other 70 are
conditional objects inside JSX (`cond && { backgroundColor: ... }`), which are a
per-row decision and are not reachable by a rewrite.

## How the 88 named keys classify

The classification is by the style key's role, which is the only signal a script can
read reliably. It was generated from the tree, not written by hand.

| Category | Sites | Carries the same colour as a border already |
|---|---:|---:|
| `pill`/`badge`/`chip`/`tag` | 56 | 28 |
| `control` (selected / tonal button, tab, option) | 8 | 0 |
| `row`/`card`/`panel`/`tile` | 10 | 0 |
| `banner`/`notice`/`callout` | 6 | 0 |
| other | 8 | 0 |
| avatar / icon circle | 0 | 0 |

A pill is a component whose whole job is to carry state, so its 56 sites are
legitimate and stay.

## What was converted, and why it is information-preserving

58 sites, in 22 files. Each conversion keeps the state on something other than a
wash:

| Conversion | Sites | Why it loses nothing |
|---|---:|---|
| wash dropped where the same colour was already the border | 29 | the border still says it; "one surface is one border" |
| wash replaced with `colors.bg.card` where a banner or card already had a border | 24 | the surface survives, the tint does not; the icon and text carry the meaning |
| avatar and icon circles made `colors.bg.secondary` | 5 | an avatar is identity, not state |

## What is left, by site

These need a decision per surface — which pill, which icon, or nothing — rather than
a rewrite, which is why they are listed rather than converted.

### row/card — 10 sites

| File | Style key | Colour |
|---|---|---|
| `features/gst/returns/gstrStyles.ts` | `netBoxPositive` | `colors.warning` @ 0.082 |
| `features/gst/returns/gstrStyles.ts` | `netBoxNegative` | `colors.success` @ 0.082 |
| `features/inventories/inventoryStyles.ts` | `deadStockSummaryRow` | `colors.danger` @ 0.051 |
| `features/inventories/inventoryStyles.ts` | `rowLowStock` | `colors.warning` @ 0.071 |
| `features/invoices/purchase/purchaseStyles.ts` | `itemRowOdd` | `colors.bg.secondary` @ 0.251 |
| `features/invoices/purchase/purchaseStyles.ts` | `modeFilterRowActive` | `colors.primary` @ 0.082 |
| `features/manufacturing/manufacturingStyles.ts` | `presetPanel` | `colors.primary` @ 0.031 |
| `features/manufacturing/manufacturingStyles.ts` | `presetPanelSuccess` | `colors.success` @ 0.031 |
| `features/reports/reportStyles.ts` | `dataErrorBox` | `colors.danger` @ 0.071 |
| `screens/integrated/rbac/rbacStyles.ts` | `permRowEnabled` | `colors.primary` @ 0.063 |

### banner/notice — 6 sites

| File | Style key | Colour |
|---|---|---|
| `features/manufacturing/manufacturingStyles.ts` | `quickSetupBanner` | `colors.success` @ 0.063 |
| `features/manufacturing/manufacturingStyles.ts` | `errorBanner` | `colors.danger` @ 0.082 |
| `features/manufacturing/modals/stockTraceStyles.ts` | `frameBanner` | `colors.primary` @ 0.063 |
| `features/profile/profileStyles.ts` | `readOnlyBanner` | `colors.warning` @ 0.125 |
| `features/profile/profileStyles.ts` | `dangerNotice` | `colors.danger` @ 0.082 |
| `features/profile/profileStyles.ts` | `warningNotice` | `colors.warning` @ 0.082 |

### control — 8 sites

| File | Style key | Colour |
|---|---|---|
| `app/ageing/index.tsx` | `invoiceTable` | `colors.bg.primary` @ 0.251 |
| `app/pricing/index.tsx` | `tableRowDirty` | `colors.warning` @ 0.051 |
| `features/invoices/purchase/purchaseStyles.ts` | `removeLineButton` | `colors.danger` @ 0.071 |
| `features/manufacturing/manufacturingStyles.ts` | `toggleRowDanger` | `colors.danger` @ 0.071 |
| `features/manufacturing/modals/bmrReportStyles.ts` | `tableRowTinted` | `colors.bg.secondary` @ 0.376 |
| `features/profile/profileStyles.ts` | `subTabActive` | `colors.primary` @ 0.071 |
| `screens/integrated/RouteScreen_inventorydispatch.tsx` | `selectedChallanBar` | `colors.primary` @ 0.071 |
| `screens/integrated/RouteScreen_inventorydispatch.tsx` | `challanRowSelected` | `colors.primary` @ 0.071 |

### other — 8 sites

| File | Style key | Colour |
|---|---|---|
| `components/FilterDropdown.tsx` | `itemActive` | `colors.primary` @ 0.031 |
| `features/doctors/doctorStyles.ts` | `warningNote` | `colors.warning` @ 0.071 |
| `features/finance/creditNotes/CreateCreditNoteModal.tsx` | `modalError` | `colors.danger` @ 0.082 |
| `features/products/productsStyles.ts` | `removeVariant` | `colors.danger` @ 0.082 |
| `features/reports/reportStyles.ts` | `dropdownItemActive` | `colors.primary` @ 0.063 |
| `features/sales-crm/salesCrmModalStyles.ts` | `modalError` | `colors.danger` @ 0.082 |
| `screens/integrated/RouteScreen_inventorydispatch.tsx` | `modalError` | `colors.danger` @ 0.082 |
| `screens/integrated/RouteScreen_salescrm.tsx` | `modalError` | `colors.danger` @ 0.082 |

## The 70 conditional washes

They are of the shape `style={[styles.row, overdue && { backgroundColor:
withAlpha(colors.danger, 0.08) }]}` — a row that changes colour when its data is
late. Converting one means rendering a status pill in that row, which is a change to
the row's markup, not its styles. The rule keeps the count from growing while that
work happens.

## Re-running the classification

The scanner is not committed because it is a one-off: it reads every `key: { ... }`
block in the four trees, records the colour and alpha of each wash, and checks
whether the same block already sets a border of that colour. The rule in
`scripts/ui-conformance.cjs` is the durable part.
