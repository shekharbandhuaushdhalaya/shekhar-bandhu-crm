# Pilot sign-off

One block per pilot run. A pilot is not finished when the sitting ends; it is finished when
someone with the authority to accept the work writes their name against it, and the
unanswered rows are either fixed or explained.

Copy the block, fill it in, keep the newest at the bottom.

## The block

```
### <pilot id> — <date>

Pilot:            docs/pilots/<id>.md
Run by:           <name>, <role>
Sat with:         <name>, <what they do today>
Environment:      <mode flags>
The number:       before <value>  after <value>
Observations:     <n> rows, <n> with a decision, <n> carried in the programme log
Decision:         accepted | needs-changes
Decided by:       <owner name>
Attached:         observation sheet, <date>
Notes:            <one line, optional>
```

## What each decision means

| Decision | Meaning | What happens next |
| --- | --- | --- |
| `accepted` | the tasks were done unaided, and every observation has a decision | the pilot's Status line moves to `accepted`; nothing else |
| `needs-changes` | the confusion table is longer than the owner will accept | the workstream goes back; the pilot stays `pending` and is re-run after the fixes |

`needs-changes` is the normal first answer. A pilot accepted on its first run either was
too easy or was not watched carefully.

## The rule the script enforces

`node scripts/pilot-observations.js --check` fails when a pilot marked `accepted` still has
a row in its confusion table with no decision. The rule exists because the tempting way to
close a pilot is to move the Status line and leave the table half-filled, and the table is
the only part of a pilot that changes the software.

The other half of the rule — that every row is either fixed or explained — is not
mechanical. A script cannot tell whether "stays because the accountant prefers the paper
slip" is a reason or an excuse. That judgement belongs in the sign-off, above the name.

## Sign-offs

Nothing has been signed off yet. The first block goes here when the first pilot is run.
