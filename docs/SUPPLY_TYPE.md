# Supply type: inside the state or across a border

Whether a sale is charged CGST and SGST or IGST decides the tax on every document and the columns
of every return. This note records how that answer was reached before task H4, what replaced it,
and the one part of it that is still a choice.

## 1. What decided it before

Three routes, three versions of the same guess:

| Site | Before |
|---|---|
| `server/routes/sales/challans.js:459-460` | `state = challan.stateOfSupply \|\| customer.state \|\| 'Uttar Pradesh'`; intra if the **buyer's** GSTIN starts `09` or the state is Uttar Pradesh |
| `server/routes/inventory/inventories.js:254` | intra if the **customer's** GSTIN starts `09` or the customer's state is Uttar Pradesh |
| `server/routes/inventory/products.js:429` | `stateUtCode` or `'UP'` |

Two bugs hid inside that. The first: `09` is the state code of Uttar Pradesh, and it was being
read off the **buyer's** GSTIN as though it were the seller's. A firm in Bihar selling to a buyer
in Uttar Pradesh was therefore charged CGST and SGST on an inter-state supply - the buyer's state
decided the seller's. The second: when nothing was known, the answer was Uttar Pradesh. A firm
anywhere else, with an incomplete customer record, silently became intra-state.

The default was invisible because it produced a valid-looking document. Nothing failed; the tax
was simply wrong, and only a GSTR-1 reconciliation would have shown it.

## 2. What decides it now

The seller is the firm, so the seller's state comes from the firm: the state code in its GSTIN
first, then its recorded state. The buyer's state comes from the buyer's GSTIN first, then the
place of supply the document names, then the buyer's state. Two codes, compared once:

```js
resolveSupplyType({ sellerGstin, sellerState, buyerGstin, buyerState, placeOfSupply })
// { type: 'intra' | 'inter' | 'unknown', sellerCode, buyerCode, reason }
```

`reason` is `states_compared`, `seller_state_unknown` or `buyer_state_unknown`, so a logged line
says which fact decided the answer rather than only what the answer was. Nothing in the module
falls back to a home state.

State names arrive in several shapes and all of them are the same state:

| Input | Resolves to |
|---|---|
| `09`, `09-Uttar Pradesh` | `09` |
| `Uttar Pradesh`, `up`, `U.P.` | `09` |
| `Orissa`, `Pondicherry`, `Uttaranchal` | `21`, `34`, `05` |
| `09-Maharashtra` (code disagrees with name) | `27` - the name wins, and the mismatch is visible |
| `Atlantis`, `42`, `99-nowhere` | nothing |

The list is `server/constants/indianStates.js`. The admin client has its own copy; task H6a makes
those agree.

## 3. The one choice: what an unknown supply is charged as

`unknown` means one side could not be placed. It is recorded - the route logs it and the reason -
and what it is charged as is `SUPPLY_TYPE_STRICT`:

| Value | An unknown supply is charged as |
|---|---|
| `false` (default) | intra-state, which is what the routes did before this task |
| `true` | inter-state (IGST), which cannot under-collect CGST/SGST |

The default keeps the old numbers, because switching it changes the tax on documents a firm is
still filing. Turning it on is a tax position, and it is the accountant's to take; the mechanism is
one environment variable, documented in `server/.env.example` and set to `false` for both services
in `render.yaml`.

## 4. What changed at the three sites

- `routes/sales/challans.js` - the firm is read once (`Firm.findById`), the supply is resolved, and
  an unknown is logged with its reason.
- `routes/inventory/inventories.js` - same resolution for the draft challan created from an order.
- `routes/inventory/products.js` - a licence number is no longer built with `UP` when no state is
  known; the route answers `400 STATE_CODE_REQUIRED` instead, because a licence number is a
  document and a wrong one is worse than a missing one.

## 5. What this does not change

- `server/models/DrugLicense.js:13` still defaults a licence's state to `'Uttar Pradesh'`. It is a
  record of where a licence was issued, not a tax decision, and it is left for the task that takes
  on drug licences.
- Historic documents are untouched. Their tax totals stay as posted; only new documents are
  resolved this way.
- The client's state list. H6a generates one list for the admin UI; this task gives the server its
  own.

## 6. Still open

**D-B / D-D: which fact decides the buyer's state.** This task orders them GSTIN, then place of
supply, then the buyer's recorded state, which is the order GSTR-1 leans on. A firm that ships to
a different state from the one it bills to may want the ship-to address to win instead. Because the
order lives in one function, changing it is a one-line change plus its tests - but it is a tax
decision, so it is recorded here rather than assumed:

```
Decision D-B/D-D:  <not yet recorded>
```
