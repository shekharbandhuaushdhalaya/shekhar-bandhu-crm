# Sign-off matrix: who signs what

A sign-off is a decision with a name against it, not a meeting. This table is the list of
decisions the go-live programme needs, who owns each one, and what has to be true before it can
be signed.

| # | Decision | Signs | Evidence required before signing | Status |
|---|---|---|---|---|
| 1 | The blueprint deploys what we think it deploys | Owner | `render.yaml` passes `server/__tests__/renderBlueprint.test.js`; both services carry the same ledger keys | D0 merged |
| 2 | Which posting paths may post at go-live | Accountant | `CHARTERED_ACCOUNTS.md` section 1 read line by line; each flag's default agreed | open |
| 3 | Production or COGS, not both | Accountant | one of the two flags chosen; `LEDGER_COVERAGE.md` updated | open |
| 4 | Stocktake variance account | Accountant | 5050, or a new account seeded first | open |
| 5 | MR incentive timing | Accountant | expense on record, or on payment | open |
| 6 | No money or stock moves without a record | Owner | `docs/ONE_OFF_WRITES.md`; the six owed findings closed | D2a, D2b |
| 7 | The app opens fast enough on a phone | Owner | `npm run bundle` prints the entry size; `npm run budget` passes | D3 |
| 8 | The app is usable with a thumb | Owner | the touch-target audit table; no element under 44 × 44 that a user must hit | D4 |
| 9 | The documents describe the system that exists | Owner | every number in `docs/` is true of the tree; doc links and claims pass | D5 |
| 10 | A complaint becomes a ticket | Owner | D6 merged; a pilot user raised one and saw it | D6 |
| 11 | The doctor's pilot is accepted | Owner | `docs/pilots/d6.md` says `Status: accepted` | D7 |
| 12 | The accountant's pilot is accepted | Owner | `docs/pilots/d7.md` says `Status: accepted` | D8 |

## What "signed" means

A row is signed when the named person adds their name and the date to it in this file, in the
same pull request that records the evidence. A row is not signed because the code merged: the
code merging is what makes it *possible* to sign.

## What is not on this table

- Individual feature acceptance. That is the pilot's job, in `docs/pilots/`.
- Test results. Those are the gates in `IMPLEMENTATION_PLAN.md`, and they are mechanical.
