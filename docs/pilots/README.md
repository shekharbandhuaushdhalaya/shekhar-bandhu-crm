# Pilots

A pilot is a short sitting with the person who does the work, in the real system, with real
data. It is not a demo and not a test script: it exists to find the first step that
surprises them, and that step becomes a fix.

Every pilot has the same shape:

- a **Status** line the owner alone changes — `pending`, `accepted`, or `needs-changes`;
- the **artefact it retires**, because a screen that does not replace something is a screen
  nobody asked for;
- **the number** the owner records before and after;
- **tasks** written as "the person does X, unaided means Y";
- a table of **observed confusion points**, which is the actual output.

A pilot with an empty confusion table was not run carefully. Expect the first run of any
pilot to produce more confusion than the owner will accept; that is the point of
`needs-changes`.

## The series

| Series | What it covers |
| --- | --- |
| `n1`–`n12` | feature areas — legal duties, units, approvals, collections, stores, quality, manufacturing, purchasing, field force, finance, people, platform |
| `w1`–`w11` | wave retrospectives — what a delivered wave changed, and what it did not |
| `r3`–`r4` | the release — a rehearsal on a restored copy, then the staged go-live weekend |

## Feature areas

| Pilot | Area |
| --- | --- |
| [n1](n1.md) | Legal duties: licence reminders, doctor consent, DLT |
| [n2](n2.md) | Units of measure |
| [n3](n3.md) | One approval path |
| [n4](n4.md) | Collections and distribution depth |
| [n5](n5.md) | Stores and warehouse |
| [n6](n6.md) | Quality system and regulatory registers |
| [n7](n7.md) | Manufacturing depth |
| [n8](n8.md) | Raw material sourcing and purchase depth |
| [n9](n9.md) | Field force (MR) |
| [n10](n10.md) | Finance and reporting |
| [n11](n11.md) | People and plant administration |
| [n12](n12.md) | Platform and self-service |

## Wave retrospectives

| Pilot | Wave |
| --- | --- |
| [w1](w1.md) | Credit control at dispatch |
| [w2](w2.md) | The licence register |
| [w3](w3.md) | The decision engine can be trusted with the approvals |
| [w4](w4.md) | The first flow moves onto the decision engine |
| [w5](w5.md) | Supplier returns move onto the engine |
| [w6](w6.md) | Purchase orders move onto the engine |
| [w7](w7.md) | The policy console's server contract |
| [w8](w8.md) | Rules automation, starting with the expiry watch |
| [w9](w9.md) | Dunning, and rules that can be added without touching each other |
| [w10](w10.md) | Reorder, and two alerts that had been reading a field that does not exist |
| [w11](w11.md) | Payment run, and what approval does not mean |

## The release

| Pilot | Stage |
| --- | --- |
| [r3](r3.md) | The release rehearsal, on a copy of the real data |
| [r4](r4.md) | The go-live weekend |

## Running one

1. Read the pilot and pick the people. One of them must be the person who does the work
   today, not the person who asked for the software.
2. Set the environment the pilot names (`CREDIT_CONTROL_MODE=warn`, for example) and
   restart. Write down the setting; a pilot run against the wrong mode teaches nothing.
3. Sit with them. Do not help. Note every hesitation in the confusion table with what they
   said, not what you think they meant.
4. Turn the table into work: a fix, or a line in `docs/PROGRAMME_LOG.md` saying why it
   stays. A pilot that produces no change to the tree or the log was a conversation.
5. Only the owner moves the Status line, and only after the tasks were done unaided.
