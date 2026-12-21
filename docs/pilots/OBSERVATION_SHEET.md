# Observation sheet

Print this, or keep it open next to the pilot. One sheet per person per sitting. The sheet
is the output of a pilot; the software is not being tested, the person is being watched.

## Before the sitting

| | |
| --- | --- |
| Pilot | e.g. `docs/pilots/n5.md` |
| Date and time | |
| Who is sitting | name and what they do today |
| Who is watching | |
| Environment | mode flags set, e.g. `CREDIT_CONTROL_MODE=warn` |
| The number, before | |

Write the environment down. A pilot run against the wrong mode teaches nothing, and six
weeks later nobody can tell which mode it was.

## During

Write what they said, not what you think they meant. If they say "where do I put the
batch number", the row says exactly that — not "confused about batch entry". The wording is
the fix: it tells you what the screen should have said.

Rules for the watcher:

1. Do not help. A hint destroys the observation. If they are stuck for more than two
   minutes, write "stuck" and let them choose another route.
2. Write the hesitation down at the moment it happens. Reconstructed notes lose the first
   step, which is always the interesting one.
3. Count the phone calls. If they pick up the phone to ask someone, that is a step the
   procedure failed, and it is the most expensive kind of confusion.

## The table

| Where | What happened | Fix |
| --- | --- | --- |
| Screen and step, e.g. `n5` task 2 | Their words, and what they did instead | The change, or "log: stays because …" |

Every row needs a third cell. It is either a change to the tree or a line in
`docs/PROGRAMME_LOG.md` explaining why the behaviour stays. A row with an empty third cell
is an observation nobody answered, and `node scripts/pilot-observations.js --check` refuses
to accept a pilot that still has one.

### A row that is useful

| Where | What happened | Fix |
| --- | --- | --- |
| `n5` task 2, stock transfer | "It says location, but I have two racks in the same room." Typed `Rack A` into the free-text box and the transfer was refused. | Location picker accepts a rack-level value; add `Rack A` and `Rack B` to the seed data for the pilot firm. |

### A row that is not

| Where | What happened | Fix |
| --- | --- | --- |
| Stock transfer | Confusing. | Improve UX. |

The second row cannot be acted on: there is no screen, no wording, no decision.

## After

1. Read the table back to the person. Ask which row, if fixed, would save them the most
   time tomorrow. That row goes first.
2. Set the number, after, in the pilot document.
3. Move the Status line: `accepted` if they did the tasks unaided, `needs-changes` if the
   table is longer than the owner will accept. Only the owner moves it.
4. Run `node scripts/pilot-observations.js`. It lists every pilot that has recorded
   something and how many rows still have no decision.
5. Record the decision on `docs/pilots/SIGN_OFF.md` and attach the sheet to it.
