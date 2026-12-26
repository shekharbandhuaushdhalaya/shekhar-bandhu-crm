# Consent: the gate, the three modes, and the report that decides the fourth step

A pharmaceutical distributor messages doctors and chemists on WhatsApp, by SMS and by
email. Some of those messages are answers to something the person just did. Some are
service: a visit summary, a digest of the day, a reminder that a licence is about to
expire. Some are marketing: a campaign, a greeting on a festival.

The three are not the same legal object, and treating them as one boolean is how a
"marketing consent" checkbox ends up withholding a login code.

## The three purposes

| Purpose | What it is | Is it gated? |
|---|---|---|
| `transactional` | The person asked for it seconds ago: a login OTP, a sample-acknowledgement OTP | Never, in any mode |
| `service` | The answer to something already in progress: a visit summary, a digest, a licence reminder | Only after a withdrawal on that channel |
| `marketing` | A campaign, a greeting, an offer | Needs a granted record for that channel |

A call that names no purpose is treated as `marketing`. That is deliberate: the failure
mode of a forgotten argument must be "we did not send" rather than "we sent marketing to
someone who never agreed".

## The record

`Consent` is one document per party, per channel, per purpose. A doctor who agreed to
WhatsApp marketing has not agreed to SMS marketing, and one document with a single boolean
cannot express that. Each record carries the wording version the person agreed to; a
record without the words it was collected under cannot be defended, so the version is
required for a grant.

`partyType` is `Doctor` or `Customer` — the two parties the firm messages directly.

## The three modes

`CONSENT_ENFORCEMENT` is `off`, `warn` or `block`. It is read through
`featureFlags.consentEnforcementMode()`, which honours only those three exact words and
falls back to `warn` for anything else, including an empty value and a typo. A typo must
not silently disable a compliance control, and it must not silently start refusing
messages either.

The decision table, with the record for the channel the message is about to use:

| Purpose | Record | `off` | `warn` | `block` |
|---|---|---|---|---|
| transactional | any | sends | sends | sends |
| service | none, or granted | sends | sends | sends |
| service | withdrawn | sends | sends, records `CONSENT_WITHDRAWN` | refuses, records `CONSENT_WITHDRAWN` |
| marketing | granted | sends | sends | sends |
| marketing | none | sends | sends, records `CONSENT_MISSING` | refuses, records `CONSENT_MISSING` |
| marketing | withdrawn | sends | sends, records `CONSENT_WITHDRAWN` | refuses, records `CONSENT_WITHDRAWN` |

In `warn` the API response is unchanged. A caller sees `allowed: true`, exactly as in
`off`; the difference is a `ConsentCheck` row and a log line, both of which name the party,
the channel, the purpose, the verdict and what asked. `warn` is the default because
switching a compliance control on must not stop a single message: it produces the evidence
for the decision that follows.

## The observation

`ConsentCheck` holds what the gate decided when the mode did not let it act:

- the party type and id,
- the channel and the purpose,
- the verdict it would have returned,
- the mode that produced the row,
- what asked (a campaign, the greeting, the digest, a visit summary),
- when.

It holds no message text and no phone number. A shadow report answers "how many", and
storing the words would turn an observation into a second copy of the marketing database
with none of its retention rules. The TTL index retires each row after 90 days.

## Reading the report

```
GET /api/consents/shadow-report?from=2026-11-01&to=2026-12-01
Authorization: bearer <token with consent:manage>
```

The response groups the observations by channel, purpose, source and verdict, with the
number of messages and the number of distinct people in each group:

```json
{
  "from": "2026-11-01T00:00:00.000Z",
  "to": "2026-12-01T00:00:00.000Z",
  "total": 412,
  "groups": [
    { "channel": "whatsapp", "purpose": "marketing", "source": "campaign",
      "verdict": "CONSENT_MISSING", "mode": "warn", "count": 388, "people": 141 }
  ]
}
```

The window defaults to the last 30 days and is capped at 366. A wider window is a 400
rather than a scan, and the number of groups is capped at 200.

What the report is for: an owner reads `people` in the `CONSENT_MISSING` marketing rows and
decides whether those are people the firm has no evidence for (in which case `block` is
right, and the count is the size of the gap) or people whose consent exists on paper (in
which case the import in the next PR is the fix, and `block` would be wrong until it runs).

## Rolling it out

1. Deploy with `CONSENT_ENFORCEMENT=warn`. Nothing stops sending.
2. Run for at least a full campaign cycle — a month is the shortest honest window, because
   a campaign runs for a week or two.
3. Read the shadow report. Separate the `CONSENT_MISSING` groups into "no evidence" and
   "evidence on paper".
4. Import the evidence with `scripts/import-consents.js` (below). Re-read the report.
5. When the remaining `CONSENT_MISSING` count is a number the owner accepts as people the
   firm genuinely has no permission to market to, set `block`.

Nothing in this sequence needs a deploy for step 5: it is an environment change on both
Render services.

## Importing the evidence the firm already holds

Most of the consent a distributor has is on paper: a form filled at the clinic, a line in a
register, a WhatsApp thread where the doctor said yes. The import turns that into records
the gate can read, and its whole design is about not turning anything else into consent.

```
node scripts/import-consents.js --file consent.csv --firm <firmId>          # dry run
node scripts/import-consents.js --file consent.csv --firm <firmId> --commit
```

Columns: `partyType,partyId,channel,status,wordingVersion,evidence`.

The rules, in the order they apply:

| Row | Result |
|---|---|
| `partyType` not `Doctor` or `Customer` | skipped: unknown party type |
| `partyId` blank | skipped: no party id |
| `channel` not `whatsapp`, `sms` or `email` | skipped: unknown channel |
| `status` blank, `unknown`, `maybe`, `verbal`, `implied`, `assumed`, `pending`, `n/a`, `-` | skipped: not a decision |
| `status` any other word than `granted` or `withdrawn` | skipped: unrecognised status |
| `withdrawn` | applied, whatever else the row says |
| `granted` with no `wordingVersion` | skipped: grant with no wording version |
| `granted` with no `evidence` | skipped: grant with no evidence reference |
| `granted` where the record is already withdrawn | skipped: withdrawal on record wins |
| `granted` where the same wording is already on record | unchanged |

Three consequences worth stating plainly:

- **There is no default grant.** A column that is empty is a skip, not a yes. The dangerous
  version of this script is the one that grants so the shadow report looks clean, and it is
  not this one.
- **A withdrawal needs nothing but itself.** It is the person's instruction, and applying it
  is always safe. It sets both the marketing and the service status, because "stop" is one
  instruction.
- **An import cannot undo a withdrawal.** Only the person can, through the screen or the API,
  with a wording version. That is a deliberate act and it leaves a `capturedAt`.

The script is a dry run unless `--commit` is passed, and the dry run is the point: it prints
every row it would skip and why, so the spreadsheet gets fixed rather than the database. It
runs inside the firm's tenant scope, so a row cannot land in another firm, and it refuses to
run at all if the firm id does not exist.

## Withdrawing, on the screen and in the trail

Withdrawal is the one consent action a person performs against the firm, so it is the one that
has to explain itself at the moment it happens.

**On the screen.** The Withdraw control on a doctor's record opens a confirmation rather than
acting on the first tap. Its words are in `admin-crm/constants/consents.ts`
(`withdrawalCopy`), so the sentence can be read in a test:

> WhatsApp messages about products, offers and campaigns stop from now on. The record of what
> this doctor agreed to — the wording, the date and who recorded it — stays, because it is the
> proof that the messages already sent were allowed. Messages about a visit that already
> happened, or samples already handed over, are separate and are not affected.

Three claims, each true of the code: sending stops (`marketingStatus: withdrawn` on that
channel), the record survives (it is the evidence, and nothing expires it), and service messages
are a different field (`serviceStatus` is untouched by a marketing withdrawal). The toast after
the write repeats the second claim, because the last thing read should also be true.

**In the trail.** `PUT /api/consents/:party/:id/:channel` reads the row before writing it, so the
audit entry can describe a change instead of restating a value:

| Field | Withdrawal | Grant |
|---|---|---|
| `action` | `CONSENT_WITHDRAWN` | `CONSENT_RECORDED` |
| `description` | `marketing consent withdrawn for Doctor … on whatsapp; the record of what they agreed to is kept as evidence` | `Doctor … on whatsapp` |
| `details.purposes` | `['marketing']` (or `['service']`, or both) | absent |
| `details.from` / `details.to` | the status before and after | `to` only |
| `details.withdrawnAt` | the moment | absent |
| `details.kept` | `the consent record and the wording version it agreed to` | absent |

A status field answers "what is true now". The trail has to answer "what happened, to what, and
what was deliberately left alone", which is why the withdrawal carries the purposes that were
withdrawn and the wording version of the agreement that is being kept.

## Owner and lawyer must confirm

The code enforces a shape; it does not decide what the law requires. Everything below is a
question for the owner and their lawyer or consultant, and until each is answered the code
uses the placeholder named beside it. None of these is a bug to be fixed by an engineer.

| Question | What the code does today (placeholder) | Who confirms |
|---|---|---|
| The exact consent wording, and the label for each version | `wordingVersion` is a free string such as `v3-2026-04`; the wording itself lives wherever the firm prints it | Owner and lawyer |
| Which messages are *service* and which are *marketing* | `purpose` is chosen by each call site; transactional OTPs are never gated | Owner and lawyer |
| How long a consent record is kept after a withdrawal | The record is kept; nothing expires it | Lawyer |
| How long `ConsentCheck` observations are kept | 90-day TTL, set on the model | Owner |
| Whether withdrawals by customers and MRs are gated the same way as doctors | Only doctors are gated today; `Customer` records exist but no send path reads them | Owner |
| DLT registration and the template ids for SMS | Not implemented in code; SMS templates carry a status field only | Owner and consultant |
| Who may run an import, and whether it needs a second person | Any user holding `consent:manage`; the route and the CLI are both dry-run first | Owner |

Two further points the code cannot settle:

- **Evidence sufficiency.** The import accepts any non-empty `evidence` string. Whether "a
  page in the register" is enough, or whether a signed form is needed, is the lawyer's call.
- **Retention of the observation.** `ConsentCheck` holds no message text and no phone
  number, so it is not personal data in the ordinary sense, but the TTL is still a policy
  choice rather than a legal conclusion.
