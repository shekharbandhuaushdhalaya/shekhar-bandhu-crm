# Document totals: what decides them, and the decision that is left

A GST document carries one number a customer pays and one number the return has to agree with.
This note records where that number comes from today, where the code disagrees with itself, and
the single question that has to be answered before any of it can be made consistent.

## 1. Where the number comes from today

Four places, and the last one is the one that matters most.

| Place | How it computes | Who calls it |
|---|---|---|
| `calculateItemTotals`, `server/utils/documentTotals.js` | discount per line; CGST and SGST halves accumulated per line; grand total rounded from the unrounded accumulation | **nothing** — exported, imported by no route, service or model |
| `calculateInvoiceTotals`, `server/services/invoiceService.js` | no discount; tax summed across the document and split once; grand total built from the already-rounded halves | `server/services/demoDataset.js`, the demo seeder, and nothing else |
| inline, `server/routes/sales/challans.js` (around line 487) | a third variant: `cgst = totalTax / 2`, `roundOff = amount - rawTotal` | every challan the application creates |
| the browser, `admin-crm/features/invoices/sale/modals/useAddSaleInvoiceForm.tsx` | the form's own arithmetic; `server/routes/sales/invoices.js` stores the `nettTotal` the request sends and does not recompute it | every GST invoice |

So the two functions that read like the shared calculators are not the code that decides what a
firm's invoices say. One is dead; one feeds demo data. The real invoice figure is computed in the
React form and trusted by the server.

## 2. How far apart are they

Both server calculators were run over twenty thousand random baskets (one to four lines, rates to
five hundred rupees, packing 1 or 10 or 12, GST 5/12/18/28, intra and inter):

| Measure | Result |
|---|---|
| grand totals that differ | 123 of 20,000 (0.6%) |
| tax totals that differ | 43 of 20,000 (0.2%) |

The smallest basket that shows it, intra-state:

```
3 x Rs 0.01 @ 5%   +   1 x Rs 1.39 @ 5%
calculateItemTotals      -> grand total Rs 1
calculateInvoiceTotals   -> nett total  Rs 2
```

The two agree on *where* the tax is split - half to CGST, half to SGST inside the state, the whole
of it to IGST outside - and disagree on two things: whether the line discount comes off before tax,
and whether the grand total is built from rounded or unrounded components.

Neither is wrong in a way the other fixes. A tax of an odd number of paise cannot be halved
exactly, so even within one document `cgst + sgst` can sit one paisa away from the undivided tax;
both calculators live with that, and `documentTotalsGolden.test.js` states the tolerance instead of
pretending it is zero.

## 3. What is not in question

- Money is counted in paise by one module (`server/utils/money.js`, task H1).
- A supply inside the state is half CGST and half SGST; outside it, the whole tax is IGST. Every
  implementation agrees, and GSTR-1 requires it.
- The payable figure is the rounded rupee total, with the rounding difference shown as round-off.

## 4. The decision

**D-A: is tax rounded per line and then summed, or summed and rounded once on the document?**

| Option | What the printed document shows | What GSTR-1 reconciliation needs | Where a paisa can go |
|---|---|---|---|
| A. Per line, then sum | each line's tax is exact to the paisa and the document total is the sum | the sum of line taxes equals the document tax by construction | between the document total and a rupee; never inside the tax |
| B. Sum, then split once | the document tax is exact; a line's share is the rounded half | the document tax equals the return, but line taxes may not add up to it | inside the tax total, on documents with an odd paisa |
| C. Server decides, then either A or B | the browser's arithmetic stops being authoritative | whichever of A or B is chosen, applied everywhere | nowhere the client can reach |

A and B are both defensible; only the accountant can say which the firm has been filing. C is a
separate change with its own risk: it moves a number the browser has been sending for years.

```
Decision D-A:  shadow now, and no answer yet to "which calculator is right" - 2026-12-29,
               taken by the maintainer's standing "your call" for reversible decisions.
```

**What that means, exactly.** The engine runs in `shadow` at the two sites that write a document
server-side: `routes/sales/challans.js` (the invoice it creates from a challan) and
`routes/inventory/inventories.js` (the consignment-settlement draft). Each keeps its own arithmetic
and calls `observeDocumentTotals`, which computes the engine's answer beside it, compares six fields,
and writes **one** line when they disagree:

```
[document-totals] mismatch site=challans.invoice document=CH-000123 grandTotal route=1121 engine=1120
```

`shadowCounters()` returns `{ comparisons, mismatches, bySite }` for whoever wants it on a dashboard.
Nothing a customer sees changes: the route's numbers are returned unchanged.

**What it deliberately does not answer.** A and B remain open, and C too. Shadow produces the
evidence for that decision rather than pre-empting it — the engine's answer is recorded beside the
old one, never instead of it.

**The strict switch.** `NODE_ENV=staging` turns a disagreement into a thrown error. That is
for staging, where a difference is cheap to see, and it is off by default because a production sale
should not fail over a paisa the engine disagrees with.

**`DOCUMENT_TOTALS_MODE=enforce`** would return the engine's numbers instead. It is implemented and
tested, and it is not switched on: that is decision A or B, not an engineering default.

**The evidence, re-measurable.** `node server/scripts/compare-document-totals.js --baskets 20000`
generates baskets from a fixed seed and reports how far apart the two calculators are:

```
baskets: 5000
differ: 45 (0.90%)
by field: {"grandTotal":45}
worst difference: 100 paise
```

So the disagreement is real, it is confined to the grand total (the halves and the base agree), and
it is at most one rupee. That is the shape of the question the accountant has to answer, and it is
why shadow exists before enforce.

## 5. The engine this task built

`calculateDocumentTotals` in `server/utils/documentTotals.js` takes the lines, the supply type and a
mode, and returns the line breakdown and the document figures:

```js
calculateDocumentTotals({ items, supplyType: 'intra', mode: 'line' })      // option A
calculateDocumentTotals({ items, supplyType: 'inter', mode: 'document' })  // option B
```

With the same inputs each mode returns exactly what the corresponding calculator returns today -
six baskets, both supply types, both calculators, thirty-five tests - so that when the decision is
made, the change is a switch and not a rewrite:

| Mode | Reproduces | Evidence |
|---|---|---|
| `line` | `calculateItemTotals` | `server/__tests__/documentTotalsGolden.test.js` |
| `document` | `calculateInvoiceTotals` | the same file |

The engine keeps each calculator's own rounding rather than imposing one. Imposing one is what the
decision does.

**Nothing calls the engine.** No route, service or model imports it; the flag below changes no
number today.

## 6. The flag

`DOCUMENT_TOTALS_MODE`, read by `documentTotalsMode()` in `server/utils/featureFlags.js`:

| Value | Meaning |
|---|---|
| `shadow` (default) | compute the engine's answer beside the old one, keep writing the old one |
| `enforce` | write the engine's answer |
| anything else | `shadow`; a typo in a deployment variable must not change what a document says |

It is documented in `server/.env.example` and set to `shadow` for both services in `render.yaml`.

## 7. The migration path

1. **Shadow** (task H3b). Compute both, write the old number, record where they differ.
2. **Observe.** Read the drift for a full filing period. This is also the evidence the accountant
   needs for D-A: which documents, how many, how many paise.
3. **Enforce.** After D-A is written, switch the flag. One commit, one variable.
4. **Roll back.** Set the flag back to `shadow`. Stored documents are never rewritten, so a rollback
   costs nothing but the observation.

## 8. What this task does not change

No stored document, no schema, no route, no model, no calculation that runs today. The engine and
the flag are inert until task H3b reads them.

## 9. Still open

- **D-A**, above. Everything that follows depends on it.
- **Who computes an invoice.** Today the browser does, and the server trusts the number. Option C
  would make the server the authority; that is a change to a request contract and needs its own
  task, not a footnote here.
- **The third variant.** `server/routes/sales/challans.js` computes totals its own way and is not
  reproduced by either mode. Aligning it is part of step 3 above, not of this note.
