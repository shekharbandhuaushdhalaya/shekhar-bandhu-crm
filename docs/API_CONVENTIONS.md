# API conventions: the names a caller may use

A caller should not have to know which route it is talking to in order to send a date range or a
search term. This note records the names every endpoint now accepts, the older names it still
honours, and the parts of the API's shape that are still being decided.

## 1. Query names

| Purpose | Canonical | Still accepted | Read through |
|---|---|---|---|
| Range start | `from` | `startDate`, `dateFrom` | `readDateRange()` |
| Range end | `to` | `endDate`, `dateTo` | `readDateRange()` |
| Search term | `search` | `q`, `query`, `name` | `readSearch()` |
| Page | `page` | - | `readPagination()` |
| Page size | `limit` | - | `readPagination()` |

All of it lives in `server/utils/queryParams.js`. When a caller sends both a canonical name and an
older one, the canonical name wins; an empty or whitespace-only value counts as absent, so
`?search=&q=paracetamol` still searches for paracetamol.

Fourteen routes read these names before this task, in three different vocabularies. They now all
accept the canonical names. Nothing that worked yesterday stopped working - the older spellings are
still read, which is the whole point of a migration that a front end can follow at its own pace.

### What the helpers deliberately do not decide

Whether a range may be open-ended. Some endpoints require both ends (`payments`, `creditNotes`,
`tally` answer `400`), some accept one (`inventory-entries`, `stockMovements`). That is a property
of the endpoint, not of the name, so validation stays in the route and the helper only reports what
was sent.

Pagination is bounded the same way everywhere - a page below one is page one, a size above the
maximum is the maximum - but the defaults differ where the route already had one (`50` for lists,
`24` for the portal catalogue).

## 2. Response envelopes

Measured across the 144 route files: 28 responses open with `{ items`, 15 return a bare
`items`/`rows`/`results`/`list`, and the rest return a domain object of their own shape. A list
endpoint that paginates returns:

```json
{ "items": [], "total": 0, "page": 1, "limit": 50, "totalPages": 0 }
```

Making that true everywhere is task H5b, which changes what a client parses and therefore gets its
own branch and its own compatibility story. This note records the shape so the two tasks do not
disagree about it.

## 3. What a scanner holds, and what it only records

`server/__tests__/apiConventions.test.js` reads the tree and compares it with
`server/__tests__/apiConventionsBaseline.json`. Two kinds of rule come out of that.

**Absolute, because the tree already satisfies them:**

| Rule | Measured |
|---|---|
| every `authorize()` name is `resource:action`, both halves camelCase-safe | 119 names, 0 exceptions |

**Ratchets, because the tree does not satisfy them yet.** What exists today is recorded; a new
deviation fails the build, and so does *removing* a deviation without re-recording it - the baseline
is only allowed to change on purpose:

| Rule | Recorded debt |
|---|---|
| approve/reject/cancel/finalize/release use PATCH; reverse uses POST | 7 routes off the proposed verb |
| list endpoints return `{ items, total, page, limit, totalPages }`, never a bare array | 15 bare list responses in 15 files |
| a model's status words stay inside the recorded vocabulary | 92 words across 69 enumerations |

`docs/STATUS_VOCABULARY.md` carries the vocabulary in prose; the JSON is the copy the scanner reads.

```bash
# after a deliberate change
UPDATE_API_CONVENTIONS=1 npx jest apiConventions
```

The scanner changes no route, model or permission. Every rule it holds is *proposed* until the
owner settles the vocabulary and the envelopes:

```
Decision D-E:  <not yet recorded>
```

## 4. Action verbs and status words

`PATCH` is the verb for approve, reject, cancel, finalize and release; `POST` leads for `reverse`.
Status strings differ between models (`pending` in 44 places, `pending_approval` in 5, `completed`
in 22, `closed` in 9), and the active flag appears as `isActive` (18) and `active` (21).

Renaming either is task H6b, and it stops at its own gate:

```
Decision D-C:  <not yet recorded>
```

Until that line is filled in, nothing renames a status word or an active flag; H5a only touches how
a query is read.

## 5. What this does not change

- No response body. H5a reads query names; it does not add, remove or rename a field.
- No verb, no status word, no model.
- No default that a route already had, except that a canonical name now beats an alias when both
  are present.
