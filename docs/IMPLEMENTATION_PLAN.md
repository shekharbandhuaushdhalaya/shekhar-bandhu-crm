# Implementation plan: the order, and the gate between each step

Every step ships as its own branch and its own pull request. A step does not start until the one
before it is merged, because each one changes the baseline the next one measures against.

| Step | What it changes | Gate that must be green before the next step |
|---|---|---|
| D0 | `render.yaml` is valid, and a test keeps it valid | blueprint parses; every env key has a value; staging carries no production-only key |
| D1 | every new money path is behind a flag; a parity test proves it | flag off writes no journal; flag on writes exactly one |
| D2a | the one-off writes are found and listed | the scan and its baseline agree |
| D2b | the writes that leave no record are closed | a write leaves an actor, a reason and a quantity |
| D3 | the entry bundle is under 720 KiB | `npm run bundle` prints the size; `npm run budget` passes |
| D4 | nothing interactive is below 44 × 44 | the touch-target audit table lists every remaining element |
| D5 | the nine documents and the baseline | every number in them is true of the tree |
| D6 | feedback: a complaint becomes a ticket | a pilot user can raise one and see it |
| D7 | pilot with the doctor, the MR and the accountant | `docs/pilots/d6.md` carries `Status: accepted` |
| D8 | the sign-off matrix is complete | `docs/pilots/d7.md` carries `Status: accepted` |

## 1. What ships in this programme, and what waits

The steps above are the ones the brief fixes. Three of them depend on a person, not on code:

- D3 needs a build to measure, and the build is the slowest thing in the repository.
- D7 and D8 need a pilot the owner runs with real users. `docs/pilots/d6.md` and
  `docs/pilots/d7.md` exist and read `Status: pending`; D7 starts when the first reads
  `accepted`, and D8 when the second does.

## 2. Order inside a step

1. Read the code the step touches. Write down what it does now, not what it should do.
2. Add the scope entry to `docs/task-scopes.json`.
3. Write the test that fails.
4. Make the change.
5. Run the gates: server lint and suite, client typecheck, lint, UI conformance and tests, doc
   links and claims, README counts.
6. Commit in small pieces, each saying why rather than what.
7. Open the pull request with the exit checks pasted in.

## 3. The three decisions that are not code

These block the ledger flags, and no amount of work in this repository answers them:

1. **Production or COGS, not both.** `LEDGER_PRODUCTION_POSTING_ENABLED` and `LEDGER_COGS_ENABLED`
   answer the same question twice. The accountant picks one.
2. **Stocktake variance account.** 5050 Stock written off, or a dedicated variance account.
3. **MR incentive timing.** Expense on record, or on payment.

`CHARTERED_ACCOUNTS.md` section 4 states them in the accountant's terms.
