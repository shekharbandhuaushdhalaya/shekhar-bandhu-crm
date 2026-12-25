# Remaining roadmap: what is left after this programme

Two tables. The first is what changed, with the evidence. The second is what is still open, with
the decision or the work that closes it. Nothing here is aspirational: a row marked delivered
has a pull request, and a row marked open does not.

## 1. Before and after

| Area | Before | After | Evidence |
|---|---|---|---|
| Deployment blueprint | env entries with no value; a key missing from one service | every entry carries a value; staging carries no production-only key; a test keeps it that way | D0, `server/__tests__/renderBlueprint.test.js` |
| Money paths | campaign spend changed a number on a campaign and posted nothing | spend is a document; it posts only behind `LEDGER_CAMPAIGN_SPEND_POSTING_ENABLED`; every posting path is classified by a parity test | D1, `server/__tests__/ledgerFlagSafety.test.js` |
| One-off writes | unknown — nobody had listed them | 25 routes listed, 6 owed a voucher, 3 closed with code and tests | D2a, D2b |
| Ledger flags | six, undocumented in one place | six, each with a default, an owner question and an account mapping | `CHARTERED_ACCOUNTS.md` |
| Access | roles known in code only | every permission and every role default in one table, generated from the same file | `ACCESS_MATRIX.md` |
| Screens | known by walking the app | 51 screens with what each moves and who it is for | `FEATURE_MATRIX.md` |
| Documents | scattered | nine documents and a machine-readable baseline | this folder |

## 2. Still open

| # | Item | Closes it | Blocks |
|---|---|---|---|
| 1 | Entry bundle above 720 KiB | code-splitting the shell until `npm run bundle` prints ≤ 737,280 B | D3, and the phone experience |
| 2 | Interactive elements below 44 × 44 | style fixes plus the audit table | D4, and use with a thumb |
| 3 | No feedback path from a pilot user | a `Feedback` model, routes and a screen | D6, and the pilot |
| 4 | Production or COGS, not both | the accountant picks one | turning either flag on |
| 5 | Stocktake variance account | 5050, or a new account | turning `LEDGER_STOCKTAKE_POSTING_ENABLED` on |
| 6 | MR incentive timing | expense on record, or on payment | turning `LEDGER_MR_INCENTIVE_POSTING_ENABLED` on |
| 7 | Per-warehouse stock accounts | a decision, then a migration | nothing today; it is a preference, not a defect |
| 8 | The 19 remaining one-off writes that are already recorded | nothing — each leaves a record; they are listed so the list cannot grow | nothing |

## 3. The order that costs least

1. Items 4, 5 and 6 — they are decisions, not work, and they unblock the flags.
2. Item 1 — the bundle, because it is measurable and it is the slowest thing a user feels.
3. Item 2 — the touch targets, because it is the cheapest visible improvement.
4. Item 3 — feedback, because the pilot needs it to be useful.
5. Items 7 and 8 — whenever, or never.

## 4. What this programme did not do

It did not turn a single ledger flag on. That is deliberate: the flags exist so the accountant can
choose, and a programme that turns them on has made the choice for them.
