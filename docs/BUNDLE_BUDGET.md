# Bundle budget: what the app may cost to open

The entry bundle is the JavaScript a phone downloads before it can show anything. It is the only
part of the app a user waits for, so it has a ceiling, and the ceiling is checked by a command
rather than by memory.

## 1. The numbers

| Measure | Ceiling | Measured on `cd146a37` | Headroom |
|---|---|---|---|
| Entry JavaScript, gzip | 720 KiB (737280 B) | 731927 B | 5353 B |
| Whole export, uncompressed | 6 MiB (6291456 B) | 5656201 B | 635255 B |

The ceiling moved from 724 KiB to 720 KiB in D3. It was raised to 724 KiB for the #311–#326
train, and that raise is now paid back: the train's growth is absorbed by a real change, not by a
smaller number.

## 2. How to check it

```bash
cd admin-crm
npm run build -- --source-maps   # writes dist/
npm run bundle                   # prints the entry size
npm run budget                   # exits non-zero if either ceiling is passed
```

`npm run bundle` prints one machine-readable line:

```
WEB_BUNDLE_METRICS entry=2988450B entry_gzip=731927B js_chunks=37 total_export=5656201B ...
```

`npm run budget` runs the same measurement with `--check` and prints `BUDGET_OK`, or a
`BUDGET_FAIL` line for each ceiling that is passed.

The measurement deletes the source maps after it reads them, so `dist/` is not left with a
duplicate copy of every source file.

## 3. What D3 changed

The customer 360 dialog (`features/parties/customers/modals/CustomerDetailModal.tsx`) was in the
entry: 6981 B of the shell, for a dialog nobody sees until they tap a customer. It is now loaded
on first open:

```tsx
const CustomerDetailModal = React.lazy(() => import('../../features/parties/customers/modals/CustomerDetailModal'));
```

and rendered only while it is visible, inside a `Suspense` with no fallback. The dialog already
returned `null` when closed, so nothing about it changes except when its code arrives.

Entry gzip went from 737897 B to 731927 B: 5970 B less to download before the app opens.

## 4. What keeps it from drifting back

- `server/__tests__/clientBundleBudget.test.js` pins the ceiling at 720 KiB, the two commands, and
  the fact that the metrics script fails on an overflow.
- `performance-budget.json` records the measurement in its notes, and the test checks that the
  recorded measurement is under the ceiling.
- CI runs `npm run budget` after the export, so a change that grows the entry fails the build
  rather than the user's phone.

## 5. The next 120 KiB

720 KiB is not the 600 KiB target. The remaining gap is not a config change; it is work on what
the shell imports. The three largest things in the entry are React DOM (about 92400 B gzip), the
virtualised list implementation (about 15500 B) and the `buffer` polyfill (about 11500 B).
The first two are not removable. The third is: something in the shell pulls in Node's `buffer`,
and finding it is the cheapest next step.
