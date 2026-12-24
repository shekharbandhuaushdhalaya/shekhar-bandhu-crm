# Marketing features: what ships, what waits, and why

Five marketing surfaces exist on the server. Three are wired into the app, two are not, and the
difference between them is not a UI gap — it is a missing engine in one case and a missing
approval gate in the other. This file records which is which so nobody schedules "build the
screens for the API" work that would ship nothing.

---

## 1. The inventory

| Surface | Server | In the app | Verdict |
|---|---|---|---|
| Campaigns | `server/routes/marketing/campaigns.js`, `GET/POST/PATCH /api/campaigns` | `screens/integrated/RouteScreen_campaigns.tsx`, `features/campaigns/**` | **Ships.** Plan, budget, preview, launch, pause, complete |
| Social publishing | `server/routes/marketing/social.js` — `/auth-url`, `/accounts`, `/publish` | `utils/api/domains/crm.ts` (`getSocialAccounts`, `getSocialAuthUrl`, `publishSocialPost`) used by the campaigns screen | **Ships.** Connect an account, publish, see the per-platform outcome and failures |
| SMS templates with DLT | `server/routes/marketing/smsTemplates.js`, `GET/POST/PATCH /api/sms-templates` | `features/compliance/SmsTemplateRegister.tsx` behind `sms:view` | **Ships.** Register a template, record operator approval, retire it |
| Drip campaigns | `server/routes/marketing/dripCampaigns.js` — list, create, `PATCH /:id/status` | nothing | **Waits: no engine** |
| WhatsApp broadcast | `server/routes/marketing/whatsappCampaigns.js` — `POST /broadcast`, queued as `whatsapp.broadcast` | nothing; `admin-crm/utils/appEventNames.ts` says so in a comment | **Waits: no recipient list** |

## 2. Why drip campaigns wait

`models/DripCampaign.js` holds a name, a status and steps. No service steps them. A grep for the
model outside its route and tests finds nothing:

```sh
grep -rn "DripCampaign" server --include=*.js | grep -v test
# server/routes/marketing/dripCampaigns.js, server/models/DripCampaign.js
```

A screen for this route set would let a user create a drip campaign, set it active, and watch
nothing happen. The honest order of work is: a scheduler that takes a step that is due, sends it
through the consent-checked send primitive, and records the result — and only then a screen.

Everything needed for the engine exists: `server/services/jobQueue.js` runs handlers on a poll
loop, and `sendMultiChannelNotification` already refuses marketing to a doctor who has not
consented. The missing piece is the step advance, and it is a server task.

## 3. Why WhatsApp broadcast waits, and what it must not skip

`POST /api/whatsapp-campaigns/broadcast` takes a raw array of phone numbers, creates a
`BroadcastCampaign`, and enqueues `whatsapp.broadcast`. `server/services/notificationJobs.js`
runs it: one `sendMultiChannelNotification(phone, message, { purpose: 'marketing' })` per
recipient, with per-recipient status. Consent is enforced, because the send primitive checks it.

What is missing for a screen is the input: a recipient list. A broadcast screen that asks a user
to paste phone numbers would ship a marketing tool with no consent record for anyone who is not
already a doctor in the CRM — a whole number pasted from a spreadsheet has status `failed` and
the reason reads like a provider error. The screen should pick recipients from consent-granted
contacts, and that is a query the server does not expose yet.

Two further things a broadcast screen must not do:

- **Bypass the DLT template.** SMS in India needs a registered, approved template of the right
  category. `models/SmsTemplate.js` holds them and the send path enforces it; a broadcast screen
  must send template ids, not free text.
- **Re-send on retry.** The route already requires an idempotency key
  (`requiredIdempotency`), and the job skips recipients already `sent`. Keep both.

## 4. What ships now, unchanged

Nothing in this file is a task. The three wired surfaces were checked in C4 and are complete
enough to use:

- campaigns: create, edit, preview, launch, pause, complete, delete
- social: connect, disconnect, publish with per-platform results
- SMS templates: register, approve, retire, with the DLT ids on the record

The consent primitive underneath all of them — `server/utils/whatsappService.js` plus
`server/services/consentService.js` — is the reason this document can say "marketing" at all
without a lecture on DPDP: no caller can send marketing to a person who has not agreed.

## 5. Decision summary for the owner

1. **Ship** campaigns, social publishing and SMS templates. They are already in the app.
2. **Do not build** a drip campaign screen until a step runner exists on the server. Building
   the screen first produces a feature that looks finished and sends nothing.
3. **Do not build** a broadcast screen until the server exposes a consent-granted recipient
   query and the screen sends template ids. Building it first produces a way to message people
   who never agreed.
4. **Do not add** a fourth marketing surface before the two waits above are resolved. Three
   surfaces and one consent gate is a system someone can reason about.
