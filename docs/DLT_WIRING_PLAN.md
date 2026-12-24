# DLT wiring plan

India's DLT regime does not allow a free-text SMS to a mobile number. Every text must be
sent against a template registered with the operator, from a registered sender id, and the
template's category decides what it may carry: a `promotional` template cannot deliver an
OTP, and a `service` template cannot carry an offer.

The server already holds the register and the rule (F2 in
[`CONNECTIVITY_AUDIT.md`](./CONNECTIVITY_AUDIT.md)). What it does not have is a send path
that names a template, so the rule has never decided anything on a live send. This
document is the map that C3 promised: every call site, what it would need, and the
questions only the owner can answer. **C3 wires no provider and enforces nothing by
default.**

## The switch

`DLT_TEMPLATE_MODE`, read by `dltTemplateMode()` in `server/utils/featureFlags.js`.

| Value | What the gate does | Refuses what it refused before | Logs one line per fallback |
| --- | --- | --- | --- |
| *(unset)*, `off` | A send that names a template is checked against the register. A send that names none is not looked at. | yes | no |
| `warn` | Every fallback is classified — named template or not — and the verdict is logged. | yes | yes |
| `block` | As `warn`, and a fallback that names **no** template is refused with `DLT_TEMPLATE_REQUIRED`. | yes | yes |
| anything else | Treated as `off`. A typo must not start refusing messages. | yes | no |

Roll out as `warn`. Every call site below names no template today, so `block` stops every
SMS fallback — that is what the mode is for, and why it is not the default.

The line in the log looks like this:

```
[DLT warn] site=campaign purpose=marketing template=(none named) verdict=DLT_TEMPLATE_REQUIRED reason=...
```

`site` is the caller's `context.source`. A caller that passes none is logged as
`unspecified` rather than guessed at.

## The four call sites

All four read `sendMultiChannelNotification(phone, body, context)` in
`server/services/smsFallbackService.js`. None passes `templateName`.

| # | Call site | `source` | `purpose` | What it sends | What a DLT send would need |
| --- | --- | --- | --- | --- | --- |
| 1 | `server/services/notificationJobs.js:15` (`whatsapp.broadcast` job) | `campaign` | `marketing` | `campaign.message`, operator-written free text, one per recipient | A template **per campaign**, chosen by the operator when the campaign is built, plus the variable values its placeholders need. A campaign builder that writes its own sentences cannot be DLT-sent as it stands. |
| 2 | `server/utils/digestScheduler.js:123` (doctor greeting) | `greeting` | `marketing` | The greeting's `event.message` for a named day (birthday, anniversary) | A `promotional` template for greetings, with the doctor's name as its variable. The event text is fixed per event, so one template per event type works. |
| 3 | `server/routes/crm/medicalReps/fieldOps.js:391` (visit summary) | `visit_summary` | `service` | `messageText` built by the MR screen from the visit | A `service` template listing the products discussed and the follow-up date, with names as variables. Requires the MR screen to send fields, not a finished sentence. |
| 4 | `server/routes/crm/medicalReps/fieldOps.js:423` (sample acknowledgement) | `visit_summary` | `service` | `messageText` plus `ackUrl` | A `service` template whose variable is the acknowledgement link, plus a decision on whether a URL may sit in a template variable (see open questions). |

Site 4 reports `source: 'visit_summary'` because it was copied from site 3. Until it is
corrected, the log will attribute sample acknowledgements to visit summaries. The fix is
one word in `fieldOps.js`, which is outside C3's file allow-list; it is recorded here so
the log is read correctly in the meantime.

## Input → template field mapping

DLT templates are registered with fixed text and `{#var#}` placeholders, so what a caller
must send is *values*, not a sentence. The register's fields are in
`server/models/SmsTemplate.js`.

| Template field | Comes from | Notes |
| --- | --- | --- |
| `name` | A constant per message type, chosen by the caller (e.g. `visit-summary`) | Must be passed as `context.templateName`. This is the one field every site is missing. |
| `category` | Derived from `context.purpose` by `CATEGORY_FOR_PURPOSE` | `marketing` → `promotional`, `service` → `service`, `transactional` → `transactional`. A caller cannot set the category directly, by design. |
| `body` | Registered by the operator, not built at send time | Today all four sites build the body at send time. Under DLT the body is the template. |
| `templateId` | The operator's DLT portal | Recorded with `recordOperatorDecision`; not used at send time yet. |
| `status` | The operator's decision: `submitted`, `approved`, `rejected` | Only `approved` sends. |
| Placeholder values | Per-recipient data the caller already has: doctor name (sites 2, 3), follow-up date (3), `ackUrl` (4), campaign offer text (1) | The client currently sends the finished sentence; the variables have to be surfaced separately. |

## Open questions for the owner

These decide whether the register can be enforced, and none of them is a code change this
programme may make on the owner's behalf.

1. **Which purpose is each site?** Greetings and broadcasts are marketing; visit summaries
   and sample acknowledgements are service. Confirm, because the category is what the
   operator enforces and a `promotional` template silently cannot carry a service message.
2. **Who owns the template text?** A DLT template is registered once with the operator and
   cannot be edited at send time. Campaign messages are written per campaign, so either
   the campaign builder becomes a template picker or campaigns stay WhatsApp-only.
3. **May a URL be a template variable?** The sample acknowledgement carries `ackUrl`. If
   the operator disallows URLs in variables, the acknowledgement has to be a short code
   instead.
4. **What happens when a template is rejected after a campaign is queued?** The current
   job marks each recipient `failed` and carries on. Whether a campaign should stop at
   the first rejection is a product decision.
5. **How does DLT interact with consent?** `CONSENT_ENFORCEMENT` gates the same sends. DLT
   is a legal requirement and consent is a preference; a refused consent and a missing
   template must both be recorded, and the order they are checked in decides which reason
   a reader sees.
6. **Do the four sites keep a WhatsApp first attempt?** DLT applies to SMS only. In
   production the WhatsApp helper fails closed without credentials, so every message
   currently ends in a refused SMS. Whether the fallback stays at all is the provider
   decision behind question 3.

## What C3 did not do

- No provider was added. `sendMultiChannelNotification` still returns `SMS provider is not
  configured` in production, whatever the mode.
- No call site was changed to name a template. That requires questions 1 and 2 to be
  answered first, and those files are outside C3's allow-list.
- The default did not change. With `DLT_TEMPLATE_MODE` unset, the gate refuses exactly
  what it refused before C3.

## Turning it on

1. Deploy with `DLT_TEMPLATE_MODE=warn` (the value in `render.yaml` is `off`; flip it per
   environment when the pilot is ready).
2. Run the usual traffic — a greeting, a broadcast, a visit summary, a sample
   acknowledgement — and read `[DLT warn]` lines in the log.
3. Confirm the `site`/`purpose` pairs against the table above, and fix site 4's `source`.
4. Only after the register holds approved templates for those purposes, move to `block`.
