# Progressive disclosure in transaction forms

Batch D of `docs/UI_MINIMALISATION_ROADMAP.md`. The goal is less on screen without
losing a single field: optional data moves behind one row, the row says how much is
set, and nothing the user typed is ever hidden.

## The rule

A field belongs behind `MoreOptionsPanel` when **all three** hold:

1. it is optional — the save path works with it empty;
2. it is filled on a minority of documents (transport, e-way bill, GRN reference);
3. the user can name the block in three words, so the collapsed row is a label rather
   than a mystery.

A field that is required, or that validation can fail on, stays visible. Hiding it
moves the error somewhere the user cannot see.

## The component

`components/MoreOptionsPanel.tsx`, styles in `constants/moreOptionsPanelStyles.ts`.

- One row, `minHeight: Math.max(ControlHeight.input, 44)`, chevron on the left, label,
  and a right-hand summary: `Optional` when empty, `N set` (in the brand accent) when
  not.
- `accessibilityRole="button"` with `accessibilityState={{ expanded }}`, so a screen
  reader announces open/closed and a keyboard user can reach the fields.
- **The caller owns `expanded`.** The panel has no `useState`. A panel holding a value
  must render open, and only the caller knows which of its children carry one.

## Adoption

| Dialog | Behind the panel | Opens by itself when |
| --- | --- | --- |
| Sale invoice, `features/invoices/sale/modals/AddInvoiceModal.tsx` | Transport, Vehicle no., E-way bill no., IRN, Internal freight | any of the five has a value |
| Purchase invoice, `features/invoices/purchase/modals/AddInvoiceModal.tsx` | Transporter, Vehicle no., E-way bill / GR no., Freight expense, Supplier receipt (GRN) | any of the five has a value |

The batch dialog (`features/manufacturing/modals/LaunchBatchModal.tsx`) needs no panel:
its optional block is already disclosed by *mode*. Job work fields appear only when job
work mode is selected, and the challan reference only for `raw_materials_supplied`. A
collapsed panel there would hide a field the chosen mode already made mandatory.

## What did not change

- Every field, its label, its placeholder, its accessibility label and its save
  semantics are untouched; only the wrapper moved.
- `required` fields are outside the panel in both dialogs — `tests/moreOptionsPanel.test.cjs`
  fails if one moves inside.
- No API, validation, audit or permission change.

## Verification

`admin-crm/tests/moreOptionsPanel.test.cjs` holds five checks: the 44-point row and its
announced state, the caller-owned `expanded`, the open-when-filled rule in both dialogs,
the field list inside each panel, and the absence of `required` inside either panel.

Run: `node --test tests/moreOptionsPanel.test.cjs`, then the usual `tsc`, `eslint`,
`ui-conformance` and `npm test`.

## Not done

- Sale and purchase still do not share one line editor. The roadmap measured 43
  non-trivial shared lines out of 1,369 and cancelled that extraction deliberately.
- No screenshot comparison: this change alters the default render of two dialogs on
  purpose, so the old screenshots are not the reference. Business acceptance of the new
  default is a human step, recorded separately from CI.
