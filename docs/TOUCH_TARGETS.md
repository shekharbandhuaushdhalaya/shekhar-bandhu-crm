# Touch targets: nothing a finger must hit is smaller than 44 × 44

A control smaller than 44 points is a control a thumb misses. The rule for this app is simple:
**every element a user must tap is at least 44 × 44**, either by size or by hit area.

The number is not arbitrary: 44 pt is Apple's minimum, 48 dp is Material's, and WCAG 2.5.5 (AAA)
asks for 44 CSS pixels. The app is used one-handed in a shop, so the strictest of the three is
the right one.

## 1. What D4 fixed

Twenty-four style rules across twenty-one files. Every one was a real control: a button, an
input, a chip, a nav row, a date cell.

| File | Element | Before | After |
|---|---|---|---|
| `components/FilterChip.tsx` | `chipSm` | `minHeight: 32` | `minHeight: 44, minWidth: 44` |
| `components/ListToolbar.tsx` | `searchInput` | `height: 34` | `height: 44` |
| `components/ListToolbar.tsx` | `clearBtn` | 40 × 40 | 44 × 44 |
| `components/ListToolbar.tsx` | toolbar control | `minHeight: 40` | `minHeight: 44` |
| `components/Sidebar.tsx` | nav `row` | `height: 40` | `height: 44` |
| `components/FilterDropdown.tsx` | `trigger` | `height: 36` | `height: 44` |
| `components/CustomDatePicker.tsx` | `dayCell` | `height: 32` | `height: 44` |
| `components/GlobalSearchModal.tsx` | `searchInput` | `height: 40` | `height: 44` |
| `components/GlobalSearchModal.tsx` | `escButton` | `minHeight: 28` | `minHeight: 44, minWidth: 44` |
| `components/ResponsiveSelect.tsx` | `searchInput` | `height: 40` | `height: 44` |
| `components/WorkspaceButton.tsx` | `sm` | `minHeight: 36` | `minHeight: 44` |
| `components/WorkspaceButton.tsx` | `icon` | 32 × 32 | 44 × 44 |
| `components/WorkspacePrimitives.tsx` | `pillTab` | `minHeight: 36` | `minHeight: 44` |
| `components/WorkspacePrimitives.tsx` | `scrollButtonLeft/Right` | `width: 36` | `width: 44` |
| `components/WorkspaceSwitcher.tsx` | switcher button | `minHeight: 36` | `minHeight: 44` |
| `app/approval-centre/index.tsx` | `actionButton` | `minHeight: 36` | `minHeight: 44` |
| `features/sales-workspace/salesWorkspaceStyles.ts` | `primarySmallButton` | `minHeight: 32` | `minHeight: 44` |
| `features/medicalreps/medicalRepStyles.ts` | `fieldInput` | `minHeight: 42` | `minHeight: 44` |
| `features/medicalreps/medicalRepStyles.ts` | `circleActionBtn` | 30 × 30 | 44 × 44 |
| `features/profile/profileStyles.ts` | `inputMultiline` | `minHeight: 40` | `minHeight: 44` |
| `features/shell/shellStyles.ts` | `searchTrigger` | `height: 36` | `height: 44` |
| `features/doctors/doctorStyles.ts` | `iconBtn` | 28 × 28 | 44 × 44 |
| `features/reports/reportStyles.ts` | `height38BorderColorPrimary` | `height: 38` | `height: 44` |
| `features/orders/orderStyles.ts` | `inputShell38` | `height: 38` | `height: 44` |

One client test changed with the rule: `tests/workspaceAccessibility.test.cjs` asserted the
icon-only `WorkspaceButton` keeps a 32-point target. It now asserts 44.

## 2. What is still under 44, and why it is not a target

These are below 44 on purpose. None of them is something a user must tap; each is inside
something that is.

| File | Element | Size | What it is |
|---|---|---|---|
| `components/LeadPipelineColumn.tsx` | `countBadge` | 30 | a number, inside a card |
| `components/LeadPipelineColumn.tsx` | `avatar` | 34 | an initials disc, inside a card |
| `components/GlobalSearchModal.tsx` | `resultIcon` | 28 | a glyph, inside a 44-tall row |
| `components/WorkspacePrimitives.tsx` | `tabBadge` | 20 | a count on a tab |
| `components/WorkspacePrimitives.tsx` | `metricIcon`, `metricIconQuiet` | 28, 24 | glyphs on a metric card |
| `components/WorkspacePrimitives.tsx` | `emptyIcon` | 40 | the picture in an empty state |
| `components/DetailItem.tsx` | `icon` | 36 | a glyph beside a label |
| `components/Sidebar.tsx` | `headerAvatar`, `brandLogo` | 34, 36 | pictures |
| `features/doctors/doctorStyles.ts` | `avatarCircle`, `eventBadge` | 36, 34 | pictures and a badge |
| `features/reports/reportStyles.ts` | `iconBadge`, `mfgValIcon` | 28 | glyphs |
| `features/medicalreps/medicalRepStyles.ts` | `kpiIconBadge`, `assignmentIcon` | 28, 34 | glyphs |
| `features/manufacturing/components/mrpPlanStyles.ts` | `iconBadge` | 28 | a glyph |
| `features/inventories/inventoryStyles.ts` | `summaryDivider` | 1 × 26 | a rule |
| `app/stockmovements/index.tsx` | `notice` | 38 | a banner, not a control |
| `features/sales-workspace/salesWorkspaceStyles.ts` | `healthRow` | 42 | a read-only row |
| `features/quotations`, `features/invoices` | `amountCell` | 40 | a table cell |

### Controls the gate caught, and what changed

| File | Element | Before | After |
|---|---|---|---|
| `screens/integrated/RouteScreen_inventorydispatch.tsx` | `iconBtn` (update status, delete) | 30 × 30 | `WorkspaceButton size="icon"` (44 × 44) |
| `screens/integrated/RouteScreen_salescrm.tsx` | `iconBtn` (resolve, delete complaint, delete sample, delete target) | 30 × 30 | `WorkspaceButton size="icon"` |
| `features/finance/creditNotes/CreateCreditNoteModal.tsx` | `toggleBtn` | `height: 40` | `minHeight: 44` |
| `features/medicalreps/medicalRepStyles.ts` | `gpsButton` | `height: 40` | `minHeight: 44` |
| `features/medicalreps/medicalRepStyles.ts` | `qtyButton` (stepper) | 24 × 24 | 24 × 24 + `hitSlop={10}` |
| `features/profile/profileStyles.ts` | `qrUploadBtn` | `height: 42` | `minHeight: 44` |
| `features/quotations/quotationStyles.ts` | `itemRemoveBtn` | 40 × 40 | 44 × 44 |
| `features/doctors/doctorStyles.ts` | `catSelectBtn` | `height: 34` | `minHeight: 44` |

The stepper is the one case where the visual stays 24: three of them sit in a single row of a
dense sample card, and 44 each would push the quantity off the card. `hitSlop={10}` gives it a
44-point target, which is what section 4 describes.

## 3. How to check

`scripts/ui-conformance.cjs` carries `touch-target-small`, and it reads zero. The rule resolves
`styles.*` through the file's own sheet and every sheet it imports, then flags a pressable whose
height is fixed below 44 — either by a style key or inline — unless the tag declares `hitSlop`.

The rule exists because the grep below was the only audit for a year, and a document is not a
gate: six controls had drifted back under 44 while the file claimed the rule held.

```bash
cd admin-crm
grep -rn "minHeight: \(2[0-9]\|3[0-9]\|4[0-3]\)\b\|height: \(2[0-9]\|3[0-9]\|4[0-3]\)\b" \
  --include=*.tsx --include=*.ts components features app
```

Anything in the output is either a control that needs fixing, or a row in section 2 with a
reason. The grep is the audit for *everything* below 44; section 2 is the list of allowed
exceptions, and it only grows with a reason written beside it. The gate covers the subset that
is a pressable.

## 4. `hitSlop`, when the visual has to stay small

`hitSlop` widens the touch area without changing layout, and it is the right tool when a control
must stay visually small — a dense table, a toolbar with six icons. None of the 24 fixes above
needed that: they were controls with room to grow, and growing them also made them easier to see.
Where a control must stay small in future, add `hitSlop` rather than shrinking it below 44.
