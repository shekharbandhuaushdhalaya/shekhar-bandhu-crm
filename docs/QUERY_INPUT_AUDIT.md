# Query input audit

What every route reads out of `req.query`, what it decides for itself, and which parts now have one
reader.

## The reader

`server/utils/queryInput.js`:

| Function | Answers | Used where |
|---|---|---|
| `readPagination(query, { defaultLimit, maxLimit })` | a positive page and a bounded limit, **clamped** | the listings that already clamped |
| `readStrictPagination(query, { defaultLimit, maxLimit })` | the same two numbers, **refused** with `{ error }` | listings that returned 400 for a bad page |
| `readInt(query, names, { fallback, min, max })` | a bounded integer for a window (`days`, `months`) | `days` on inventory movements and quarantine |
| `readEnum(query, names, allowed, { fallback })` | a value from a fixed set | available; not yet adopted |
| `readBoolean(query, names)` | `true`, `false` or `undefined` | available; not yet adopted |
| `readSearch`, `readDateRange`, `hasPagination` | re-exported from `./queryParams`, so a route has one import for its query | everywhere H5a reached |

The two pagination functions exist because the tree had two behaviours, and both were deliberate:
most listings clamp (a screen that sends nothing must still get a page), and a few refuse (a caller
who asked for page −3 should hear about it). One function that did both would have changed one half
of the tree.

## Measured

```
$ node scripts/scan-query-input.js
files: 50, totals: {"pageLimit":134,"numeric":44,"date":14,"search":14}
```

| Measure | Before H7b | After |
|---|---|---|
| Route files that parse `req.query` by hand | 52 | 50 |
| `req.query.page` / `req.query.limit` read in place | 172 | **134** |
| Numeric parses straight off the query | 68 | **44** |
| Dates taken with `new Date(req.query.…)` | 14 | 14 |
| Search terms read under any name, in place | 14 | 14 |

The ratchet is per file, in `server/__tests__/queryInputBaseline.json`. A file that gains a parse
fails, and so does a file that is not recorded starting to parse at all. A total would let one file
grow while another shrank — which is the drift being counted.

## Files converted

Nine, all of them listings whose pagination was a copy of the same two lines:

| File | Was | Now |
|---|---|---|
| `routes/inventory/inventory-entries.js` | 2 clamped listings, `days` parsed in place | `readPagination`, `readInt`, `hasPagination` |
| `routes/manufacturing/quarantine.js` | 1 clamped listing, `days` parsed in place | `readPagination`, `readInt`, `hasPagination` |
| `routes/manufacturing/qualityAudits.js` | 2 listings with an inline range check | `readStrictPagination` |
| `routes/operations/dispatches.js` | 1 clamped listing | `readPagination`, `hasPagination` |
| `routes/operations/samples.js` | 1 clamped listing (default 25) | `readPagination` |
| `routes/marketing/campaigns.js` | 1 clamped listing | `readPagination`, `hasPagination` |
| `routes/system/queries.js` | 1 clamped listing | `readPagination` |
| `routes/sales/salesReturns.js` | 1 clamped listing (default 25), and the "did they page?" test | `readPagination`, `hasPagination` |
| `routes/portal/portal.js` | 1 clamped listing (default 24) | `readPagination` |

`readInt` changed one behaviour on purpose: `days=-7` used to reach the query as a negative window
and now falls back to the default. A negative window is not a request anybody can mean.

## What deliberately stays

**Two endpoints keep their own validation, because their message is the contract.**

- `GET /api/inventory/entries/movements` caps the limit at 50 and says
  *"limit must be a positive integer"*.
- `GET /api/manufacturing/quarantine/mr-sample-returns` refuses a non-whole page with
  *"page and limit must be positive whole numbers"* and a limit over 100 with
  *"limit cannot exceed 100"*.

Both are stricter than `readStrictPagination` and say something different. Converting them would
change an error string a client can read, which is not this task's to change. The ratchet holds them
where they are, and `queryInputScan.test.js` names them so the choice is visible.

**The remaining 134 page/limit reads are listed, not fixed.** They are spread across 50 files; the
programme's scope for this task was twenty route files at most. `server/__tests__/queryInputBaseline.json`
is the list, and it only shrinks.

## Not measured here

- **Which endpoints honour `from`/`to`.** H5a measured that; the table is in `docs/API_CONVENTIONS.md`.
- **Whether a route validates a date it parsed.** `readDateRange` returns the raw strings, and the
  route decides whether both ends are required — that difference is a property of the endpoint, not
  of the name, and it is not counted here.
