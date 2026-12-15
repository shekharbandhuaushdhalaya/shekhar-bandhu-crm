# eslint-plugin-react-hooks 7, and the one rule that is queued

The client runs `eslint-plugin-react-hooks` 7.1.1. Version 7 replaces the two-rule
plugin (`rules-of-hooks`, `exhaustive-deps`) with the React Compiler's analysis, so
`configs.recommended` now brings fifteen rules. This is the record of what that
meant for the codebase, and of the single rule that is not yet enforced everywhere.

## What changed

The upgrade was run against the tree and produced 124 findings in 67 files. They
were not 124 instances of one problem:

| Rule | Findings | What it is |
|---|---:|---|
| `set-state-in-effect` | 82 | A setter called synchronously inside an effect |
| `static-components` | 28 | A component declared inside a render |
| `refs` | 10 | A ref read or written during render |
| `purity` | 4 | `Date.now()` called during render |

The last three are fixed and enforced with no exceptions: 42 findings, seven files.

- **`static-components`** was one file. `BatchLifecycleCockpitModal` declared
  `Section` and `Line` inside `CockpitBody`, so each of the two dozen rows was a new
  component type on every render and React remounted it. Both are now module-scope
  components that read the shared styles themselves, and the call sites are
  unchanged.
- **`refs`** was `Toast` holding two `Animated.Value`s in `useRef(...).current` and
  `useLatestRef` writing `ref.current` during render. The animated values are now
  lazy `useState` slots (created once, never re-created, and no ref read during
  render); `useLatestRef` writes in an effect, which is where a value that is not
  needed for rendering belongs. Its initial value is still the first render's, which
  is what a mount-only effect reads.
- **`purity`** was four screens computing "5m ago" or "online" from `Date.now()`
  during render. They now use `utils/useNow.ts`, a clock held in state and advanced
  on a timer. This is not only a purity fix: those labels now age on their own
  instead of waiting for the next data refresh.

## The queued rule

`set-state-in-effect` is enforced everywhere except 46 files listed in
`eslint.config.mjs`. That list is a migration queue, not an allow-list:
`scripts/check-hooks-queue.cjs` runs before `eslint` in `npm run lint` and fails if
the queue grows, if an entry is stale, if an entry points at a file that no longer
exists, or if a file is removed from the queue without lowering the pin.

Why queue rather than fix in one pass: every remaining site needs a small behaviour
change, not a lint fix, and the change differs per screen. There are four families,
and each has one correct shape.

### Family 1 — a form that resets when it opens (about 25 sites)

`useEffect(() => { if (visible) { setName(warehouse?.name || ''); ... } }, [visible, warehouse])`.

The fix is the pattern React documents for state that should reset when a prop
changes: split the modal into a thin wrapper and a body, and key the body.

```tsx
export default function AddWarehouseModal(props: Props) {
  if (!props.visible) return null;
  return <Body key={props.warehouse?._id ?? 'new'} {...props} />;
}

const Body = ({ warehouse, ...rest }: Props) => {
  const [name, setName] = useState(warehouse?.name || '');   // no effect
  ...
};
```

The wrapper returning `null` unmounts the body, so reopening resets it, and the key
resets it when the edited record changes. Same behaviour as the effect, no effect.

### Family 2 — a loader that sets `loading` on mount (about 22 sites)

`useEffect(() => { load(); }, [load])` where `load` starts with `setLoading(true)`.

The flag is initial state, not something to synchronise:

```tsx
const [loading, setLoading] = useState(true);   // first paint is already loading
const load = useCallback(async () => {
  // setLoading(true) removed; keep setLoading(false) in the finally
}, [...]);
```

Removing `setLoading(true)` is necessary but not always enough: the rule follows a
`useCallback` called from an effect and reports every setter it can reach, even the
ones after an `await`. Two shapes satisfy it.

- A loader that only the effect calls moves into the effect as an async IIFE
  (`StockLedgerModal`, the two ledger modals).
- A loader that a button also calls stays, and the effect re-runs on a `refreshKey`
  state that the button increments. `CustomerLedgerModal` and `VendorLedgerModal`
  use this: `onSaved` bumps the key instead of calling `load()`.

A filter change then keeps the current rows visible while the new page arrives
instead of blanking the screen. That is the intended behaviour, but it is a visible
change, which is why each screen needs a look rather than a sweep.

### Family 3 — a URL parameter copied into state (about 6 sites)

`if (params.search && params.search !== search) setSearch(params.search)`.

Treat the parameter as the source of truth and derive, or apply it in the navigation
handler. Copying it in an effect gives the same value two owners.

### Family 4 — state derived from other state or props (the rest)

If a value can be computed from props or from other state, compute it. Three of the
four `purity` fixes were this shape, and so is
`CampaignPreviewPane`'s `imageLoadError`, which is now `failedUri === imageUri`
rather than a boolean kept in step by an effect.

## What not to do

Do not silence the rule with an inline `eslint-disable`. The queue exists so that
the debt is counted in one place, carries a recipe, and can only shrink. An inline
disable hides the same problem from that count.

Do not add a file to the queue. The ratchet rejects it, and the fix is usually one
of the four shapes above.

## Where the queue stands

The queue went from 60 files to 46 by converting the dialog family: twelve modals and
two detail panels now mount a body per open instead of resetting state in an effect.
`AddEditCustomerModal`, `AddEditVendorModal` and `AddQuotationModal` stay queued: each
is a long form whose seed values come from a record, so the body split means rewriting
every initializer, and `AddQuotationModal` also rebuilds its line items when the
warehouse changes. They are the next slice, one file per change.

The wrapper shape, for the record:

```tsx
export default function AddStockModal(props: Props) {
  if (!props.visible) return null;
  return <Body key={props.initialProductId ?? 'new'} {...props} />;
}

const Body = ({ warehouses, initialProductId, ...rest }: Props) => {
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?._id || '');
  ...
};
```

Returning `null` while closed is what resets a reopened dialog; the key is only for a
different record. The one behaviour change to look for is a prop that used to arrive
after open (an empty list that fills in): the form now seeds from the first render, so
the user picks the value instead of having it filled in later.
