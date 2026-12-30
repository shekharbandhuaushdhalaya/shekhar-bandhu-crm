# Connectivity audit (C0)

What this repository has built but not connected, measured rather than remembered.

- Measured commit: `origin/main` at `69409aee` ("Merge pull request #310"), 23 Dec 2025.
- Measured from: branch `ws/c0-audit-snapshot`, cut from `origin/main`.
- Every command below was run in this repository and its output is pasted as printed. Nothing
  in this file is inferred from a filename or a hunch.

## Starting point

The programme brief says `origin/main` was `a775c87e` when it was written and that all earlier
feature branches are merged. That still holds, with one difference that is not material to any
task below:

```
$ git merge-base --is-ancestor a775c87e origin/main && echo YES
YES
$ git --no-pager log --oneline a775c87e..origin/main | wc -l
19
```

The 19 commits are the navigation and shell work merged through PRs #305 to #310. No task in
this programme touches those files except `admin-crm/app/_layout.tsx` (C1, mount only) and
`admin-crm/constants/routes.ts` (C5 to C8, one entry each). Work continued.

## 1. Baselines, re-measured before anything changed

| Baseline | Command | Output |
| --- | --- | --- |
| Client tests | `cd admin-crm && npm test` | `ℹ tests 509` `ℹ pass 509` `ℹ fail 0` |
| Client types | `cd admin-crm && npx tsc --noEmit` | no output, `tsc exit=0` |
| Client lint | `cd admin-crm && npx eslint . --max-warnings 0` | no output, `eslint exit=0` |
| UI conformance | `cd admin-crm && node scripts/ui-conformance.cjs` | 12 rules, every one `0 in 0 files`, `conformance exit=0` |
| Server lint | `cd server && npm run lint` | no output, `lint exit=0` |
| Read bounding | `cd server && npx jest __tests__/queryBoundsRatchet.test.js` | `Tests: 1 passed, 1 total` |
| `UNBOUNDED_READS` | `grep -n "UNBOUNDED_READS = " server/__tests__/queryBoundsRatchet.test.js` | `10:const UNBOUNDED_READS = 155;` |
| Server audit | `cd server && npm audit --omit=dev` | `found 0 vulnerabilities` |
| Client audit | `cd admin-crm && npm audit --omit=dev` | `found 0 vulnerabilities` |

**One baseline in the brief is stale.** The brief says client tests were 501; they are 509.
The eight extra tests arrived with the merged shell work (#308 added the settings-at-foot and
search-lane tests, #309 and #310 each added one rail test). This is drift from merged work, not
a regression, and the number only matters when comparing a task's own before/after.

**Flags.** Both services in `render.yaml` carry the same five gated keys, none of them on:

```
$ grep -A2 "key: CREDIT_CONTROL_MODE\|key: PAYMENT_RUN_ENABLED\|key: THREE_WAY_MATCH_MODE\|key: LEDGER_COGS_ENABLED\|key: LEDGER_PRODUCTION_POSTING_ENABLED" render.yaml | grep "value:"
        value: "off"      # CREDIT_CONTROL_MODE (both services)
        value: "false"    # PAYMENT_RUN_ENABLED (both services)
        value: "warn"     # THREE_WAY_MATCH_MODE (both services)
        value: "false"    # LEDGER_COGS_ENABLED (both services)
        value: "false"    # LEDGER_PRODUCTION_POSTING_ENABLED (both services)
```

The remaining `value: "true"` lines in the file are `ENFORCE_TENANCY`, `TRUST_PROXY` and
`CLIENT_ERROR_REPORTING`, which are infrastructure switches, not gates on regulated records.

## 2. Findings F1 to F8

### F1. Realtime events the client never hears — CONFIRMED

```
$ grep -rhoE "emit\('[a-z0-9_]+'" server --include=*.js --exclude-dir=node_modules --exclude-dir=__tests__ \
    | sed "s/emit('//;s/'//" | sort -u | wc -l
56
```

Client registry, counted from `admin-crm/utils/appEventNames.ts` (`SOCKET_EVENTS`): 37 names.

```
server distinct: 56 client registry: 37 emitted-not-registered: 20
deviation_updated
equipment_updated
grn_updated
lead_updated
line_clearance_updated
mfg_batch_qr_revoked
mfg_batch_released
mfg_batch_updated
mfg_pack_serial_revoked
mfg_pack_serials_generated
payment_run_updated
po_updated
purchase_requisition_updated
quality_alert
recall_initiated
retention_sample_updated
supplier_quotation_updated
supplier_return_updated
vendor_qualification_updated
whatsapp_broadcast
registered-not-emitted: new_web_order
```

The brief's list of 20 is exact, name for name, and `new_web_order` is registered on the client
while no server file emits it. Verdict: 20 events die at the socket, one registry entry is
speculative. **C1** connects the 20 and records `new_web_order` in `NEVER_EMITTED_OK`.

### F2. The DLT template registry is never consulted on a real send — CONFIRMED

```
$ grep -rn "templateName" server --include=*.js --exclude-dir=node_modules --exclude-dir=__tests__ \
    --exclude=services/smsTemplateService.js --exclude=services/smsFallbackService.js
routes/sales/recurringInvoices.js:15,40,54,56,57,84,116   (a field on the recurring-invoice template, unrelated)
routes/marketing/smsTemplates.js:67                        (admin records an operator decision, not a send)
models/RecurringInvoice.js:15                              (the same unrelated field)
```

`server/services/smsFallbackService.js:30` reads `context.templateName` and only then calls
`approvedTemplateFor`. No send path passes it:

```
$ grep -rn "sendMultiChannelNotification" server --include=*.js --exclude-dir=node_modules --exclude-dir=__tests__
services/notificationJobs.js:2
routes/crm/medicalReps/fieldOps.js:390
routes/crm/medicalReps/fieldOps.js:422
utils/digestScheduler.js:52
```

The same file refuses to send in production regardless: `if (process.env.NODE_ENV ===
'production') return { success: false, channel: 'sms_fallback', phone: cleanPhone, reason: 'SMS
provider is not configured' }`. Verdict: the registry exists, is enforced nowhere on a live
send, and there is no provider behind it. **C3** makes it observable behind
`DLT_TEMPLATE_MODE` and maps the call sites; it does not wire a provider.

### F3. Automation rules exist and every one is seeded off — CONFIRMED

```
$ ls server/services/rules/
dunning.js  expiryWatch.js  licenceRenewal.js  paymentRun.js  reorder.js
$ sed -n '68,71p' server/services/automationRules.js
  await Promise.all(TYPES.map((type) => AutomationRule.updateOne(
    { type },
    { $setOnInsert: { type, enabled: false, config: REGISTRY[type].defaults } },
$ grep -n "enabled:" server/models/AutomationRule.js
10:  enabled: { type: Boolean, default: false },
```

Five rules, seeded `enabled: false`, model default `false`. Verdict: nothing runs until a person
switches each rule on. **C4** adds prerequisites and plain-language copy to the existing screen;
it changes no default.

### F4. Eleven server mounts with no client reference at all — CONFIRMED

```
$ grep -n "app.use('/api" server/src/app.js | wc -l
111
```

For each feature mount named in the brief, the client was searched for the mount name and its
camelCase and singular variants (`grep -rlE "<segment>|<camelCase>|<singular>" admin-crm
--include=*.ts --include=*.tsx --exclude-dir=node_modules | wc -l`):

```
analytics/custom-reports -> 0 client files
drip-campaigns -> 0 client files
general-expenses -> 0 client files
loyalty-schemes -> 0 client files
recurring-invoices -> 0 client files
sample-conversions -> 0 client files
stocktakes -> 0 client files
whatsapp-campaigns -> 0 client files
inventory/stock-level-audit -> 0 client files
system/idempotency-reconciliation -> 0 client files
workspace/reminder-deliveries -> 0 client files
```

Verdict: eleven server features, no screen, no typed function, no mention. **C5 to C8** build
screens for stocktakes, general expenses, recurring invoices and sample conversions. The other
seven stay unconnected by design (see section 3).

### F5. Typed API functions nobody calls, and raw requests — CONFIRMED, with two corrections

Exported functions in `admin-crm/utils/api/domains/*.ts` with no mention anywhere under
`admin-crm/` outside `admin-crm/utils/api/` (script inline in the C0 branch history; C2 commits
a permanent version as `scripts/list-unused-api-functions.js`):

```
domain files: 15 exported functions: 409 never called outside the api layer: 52
accounting.ts:getUnpostedDocuments
crm.ts:getContact
crm.ts:toggleTask
... (52 in total; the full list is what C2 writes to docs/UNUSED_API_FUNCTIONS.md)
```

The count of 52 matches the brief.

The raw calls do not match the brief in two ways:

```
$ grep -n "request(" admin-crm/screens/integrated/RouteScreen_sales-workspace.tsx
84:  ... await request<Challan[] | ChallanPage>(`/challans?page=${page}&limit=${pageSize}`);
332: ... await request(`/challans/${challan._id}/finalize`, { method: 'PATCH', ... });
333: ... await request(`/challans/${challan._id}/convert`, {
345: ... await request(`/challans/${challan._id}/reverse`, { method: 'POST', ... });
```

1. There are **four** raw challan calls, not five: one list call and the three actions.
2. They use **template literals**, so C2's exit check as written
   (`grep -c "request('/challans" ...` → `0`) already prints `0` today, before any work:

```
$ grep -c "request('/challans" admin-crm/screens/integrated/RouteScreen_sales-workspace.tsx
0
```

Verdict: the work C2 describes is real and unstarted, but its exit check cannot tell before from
after. Recorded as an owner decision in section 4; C2 has not run.

### F6. The dead sample-stock model is gone — CLOSED

The brief names a `MrSampleStock` model and says nothing references it. The measured fact is
stronger: that model no longer exists in the tree.

```
$ ls server/models | grep -i mrsample
MrSampleBag.js
MrSampleIssuance.js
MrSampleOtp.js
MrSampleReturn.js
```

Sample stock is held by those four models and the exceptions service
(`services/mrSampleStockExceptions.js`); the client's `MrSampleStock` is a TypeScript type in
`utils/api/domains/fieldforce.ts`, not a server model. There is nothing left to delete, so the
finding is closed rather than deferred.

### F7. Ledger coverage — CONFIRMED, and wider than the brief says

Every journal entry is written by `services/ledgerService.js`; the documents reach it through
`services/documentPostingService.js`, which posts nine source types:

```
$ grep -nE "^\s+sourceType: '" server/services/documentPostingService.js
156:    sourceType: 'invoice',                    postSaleInvoice
238:    sourceType: 'invoice',                    postPurchaseInvoice
312:    sourceType: 'payment',                    postPayment
338:    sourceType: 'sales_return',               postSalesReturn
379:    sourceType: 'expense',                    postGeneralExpense
403:    sourceType: 'mr_expense',                 postMrExpense
430:    sourceType: 'mr_incentive_accrual',       postMrIncentiveAccrual
454:    sourceType: 'mr_incentive_payment',       postMrIncentivePayment
516:    sourceType: isDebit ? 'debit_note' : 'credit_note',   postNote
```

The brief lists invoice, payment, sales_return, expense and mr_expense. Credit and debit notes
post too, and so do the two MR incentive legs. `reverseDocument` posts a tenth kind,
`sourceType: 'reversal'`, with the original entry as its `sourceId`.

What is *not* posted, and under which flag the rest runs, is the subject of
`docs/LEDGER_COVERAGE.md`. C0 records the shape only.

### F8. Customer portal exists on the server and nowhere else — CONFIRMED

```
$ grep -n "app.use('/api/\(portal\|public\)" server/src/app.js
207:app.use('/api/public/products', publicTenant, publicProductRoutes);
208:app.use('/api/public/queries', publicTenant, publicQueryRoutes);
209:app.use('/api/public/orders', publicTenant, publicOrderRoutes);
379:app.use('/api/portal/auth', publicTenant, portalAuthRoutes);
380:app.use('/api/public/batch-verification', publicTenant, publicBatchVerificationRoutes);
381:app.use('/api/public/pack-verification', publicTenant, publicPackVerificationRoutes);
382:app.use('/api/portal', portalRoutes);
```

Client references to any of it:

```
$ grep -rn "'/portal\|/api/portal\|'/public\|\"/public" admin-crm --include=*.ts --include=*.tsx --exclude-dir=node_modules
admin-crm/components/PublicBatchVerificationScreen.tsx:42   /public/batch-verification/<token>
admin-crm/components/PublicPackVerificationScreen.tsx:43    /public/pack-verification/<token>
```

Two public verification pages and nothing else. Razorpay appears in staff files only
(`utils/razorpay.ts`, `features/payments/PaymentModals.tsx`, invoice detail, company settings).
Verdict: a customer portal with no customer. See section 3.

## 3. Not connected, owner decisions (OPEN QUESTIONS, not tasks)

These three are recorded for a decision. No task in C1 to C9 builds them.

**F8 — Customer portal.** The server offers `/api/portal`, `/api/portal/auth` and
`/api/public/{orders,products,queries}`. There is no customer-facing front end in this
repository. `new_web_order` is registered on the client and emitted by nobody, which is the
same gap seen from the event side. Questions for the owner: does a customer portal ship at all;
if yes, is it this repository's job or a separate app; and if not, do the routes stay mounted and
public? C9 records the options in `docs/PORTAL_DECISION.md`.

**F6 — the old sample-stock model.** Closed: the file is no longer in the tree, so no task has
to delete it. Sample stock now lives in `MrSampleBag`, `MrSampleIssuance`, `MrSampleReturn` and
the exceptions service.

**F7 — Ledger coverage.** Nine document types post, plus reversals; many business documents (GRN, supplier
return, stock transfer, write-off, stocktake variance, batch issue/receipt, payment run, cheque,
MR incentive) do not. Whether that is a gap or a decision depends on how the books are kept, and
whether in-app posting or Tally is the record of account. Question: which of these must post
in-app before go-live? C9 writes the table; no posting behaviour changes in this programme.

## 4. Where the brief and the code disagree (owner action before those tasks run)

These are recorded, not resolved. Each would make its task fail a check or a scope rule as
written, so they need a decision before that task starts.

1. **C2 exit check cannot fail.** `grep -c "request('/challans"` prints `0` on untouched `main`
   because the calls use backticks. Suggested replacement for the owner's approval:
   `grep -c "request(\`/challans" ...` → `0` after the work, `4` before.
2. **C2 allow-list omits the script its build step requires.**
   `scripts/list-unused-api-functions.js` is named in the build steps but absent from C2's
   allowed paths, so `check-task-scope C2` would fail on the committed script.
3. **C2 says five raw calls; there are four** (one list plus finalize, convert, reverse).
4. **Baseline drift.** Client tests are 509, not 501 (merged shell work). No action needed; noted
   so a task's own before/after is read correctly.
5. **F7's list of posting source types** — resolved in this document: it now names credit and debit notes, and the two MR incentive legs.
6. **README counts.** Several tasks add jest suites or client test files. If
   `scripts/update-readme-counts.js --check` runs in CI and the README is not in a task's
   allow-list, that check will fail. Watch for it on the first task that adds a suite.

## 5. Scope entries

`docs/task-scopes.json` now carries C0 and C1 to C9 with the allow-lists exactly as the brief
writes them, so `node scripts/check-task-scope.js C<N>` can gate each branch.

One file had to be added to C0's list, with the owner's approval, because it pinned the old task
set: `server/__tests__/checkTaskScope.test.js` asserted that the scope file held exactly
`T0` to `T13`. Its `expected` array now lists `C0` to `C9` as well. Without that one line the
whole server suite fails on a file the programme itself created.
