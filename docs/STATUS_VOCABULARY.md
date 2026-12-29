# Status vocabulary: the words a record may be in

Ninety-two words describe the state of a record across 69 enumerations in 62 model files. That
number is not a defect by itself - a batch and an invoice are not in the same states - but a
vocabulary nobody writes down drifts into three words for one idea. This note writes it down, and
`server/__tests__/apiConventionsBaseline.json` holds the machine-readable copy the scanner reads.

## 1. The rules that hold today

Every status word is snake_case (`^[a-z][a-z0-9_]*$`) and every model's enumeration passes that
check, so it is enforced rather than aspirational.

## 2. The words, and how widely they are used

Words in more than one enumeration:

```
draft 20        cancelled 20    rejected 19     approved 19     pending 16
completed 16    failed 8        closed 8        in_progress 6   open 6
processing 5    active 5        converted 5     queued 4        sent 4
pending_verification 4          verified 4      reversed 4      skipped 3
paused 3        resolved 3      expired 3       dispatched 3    posted 3
not_tested 2    pass 2          fail 2          scheduled 2     returned 2
in_transit 2    delivered 2     checked_in 2    checked_out 2   disposed 2
submitted 2     planned 2       missed 2        superseded 2    pending_approval 2
received 2
```

Fifty-two more words appear in exactly one enumeration: `active approved auto_approved
calibration_due cancelling capa_assigned contacted dead dead_letter decommissioned executed
expiring_soon finalized flagged follow_up_done follow_up_due fulfilled given ignored
in_production initiated investigating kept lost matched needs_review no_response ok
out_for_delivery paid partial partially_completed partially_fulfilled partially_received
pending_review pending_verification processed qc_hold quarantined resolved_committed
resolved_not_committed returned_for_correction revoked running selected sending shipped shipping
stored triaged under_investigation under_maintenance unmatched used_for_investigation valid`.

## 3. Where the same idea has more than one word

These are the collisions a reader trips over. None is renamed yet.

| Idea | Words in use |
|---|---|
| Not yet decided | `pending`, `pending_approval`, `pending_review`, `pending_verification`, `submitted`, `planned`, `scheduled`, `queued` |
| Finished | `completed`, `partially_completed`, `fulfilled`, `partially_fulfilled`, `closed`, `finalized`, `executed`, `posted`, `paid` |
| Stopped | `cancelled`, `cancelling`, `reversed`, `revoked`, `disposed`, `decommissioned`, `superseded` |
| Outcome of a check | `pass`, `fail`, `ok`, `valid`, `verified`, `not_tested`, `skipped` |
| In flight | `in_progress`, `processing`, `running`, `sending`, `in_transit`, `shipping`, `dispatched`, `out_for_delivery`, `sent` |

Some of those differences are real: `fulfilled` belongs to an order, `posted` to a ledger entry,
`paid` to an invoice. Some are not: `pass`/`ok`/`valid` all mean "the check found nothing", and
`fail`/`failed` differ only in grammar.

## 4. The rules the scanner holds

- A model may not introduce a word outside this vocabulary. Adding one is possible - it means
  editing `apiConventionsBaseline.json` deliberately, in a commit that says why.
- A word may not disappear silently either. Removing one is the same deliberate act, in the other
  direction.
- Snake_case is absolute.

```bash
# after a deliberate change to the vocabulary
UPDATE_API_CONVENTIONS=1 npx jest apiConventions
```

## 5. The decision this note is waiting for

Which word the firm wants for each of the five ideas above. It is not a naming preference: a status
word reaches exports, filters, dashboards and, for documents, the printer. `docs/API_CONVENTIONS.md`
records it as:

```
Decision D-C:  <not yet recorded>
```

Until it is recorded, task H6b writes the vocabulary and stops before renaming anything - the same
shape as H3a: the mechanism first, the decision second.
