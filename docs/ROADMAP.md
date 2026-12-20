# Roadmap

One ordered plan from the measured state of 2026-12-10 to pre-production. Each item
carries a *done when* line, because a roadmap without one turns into a wish list.

Measurement lives in `docs/CODE_ALIGNMENT_AND_UI_REVIEW.md` (append-only log, newest
section at the end). This file is the short version: what is next, in order, and what
"next" means.

## Gates today

| Gate | Result |
| --- | --- |
| Server tests | 400 suites, 2,378 tests, green |
| Client tests | 63 files, 394 tests, green |
| `tsc --noEmit` | clean |
| `eslint --max-warnings 0` | clean |
| UI conformance | 45 rules, 0 deviations |
| OpenAPI | 523 operations from 650 route handlers |
| Client API | 358 call sites across 14 domains |
| Client routes | 69 files under `admin-crm/app/` |

## Done in this pass

1. **Tasks surface, end to end.** `utils/api/domains/tasks.ts`, `features/tasks/TasksScreen.tsx`,
   `app/tasks/index.tsx`, a `tasks` nav group and its sidebar section. Gated on
   `task:view` / `task:create` / `task:edit`.
2. **Email obeys the consent gate.** `services/emailService.js` now resolves the address
   through the same `consentService` the WhatsApp sender uses. Transactional mail
   (password reset) is never gated; marketing is refused on a missing or withdrawn grant.
   Six tests in `__tests__/emailConsentGate.test.js`.
3. **Permissions that were only words.** `invoice:markPaid` and `cash:access` were in the
   catalogue and read by nothing; both are gone. `campaign:analytics` was in the same
   state, so it was given real work: `GET /api/campaigns/analytics`, plus stripping of the
   performance block from campaign list and detail for callers without it.
   `inventory:viewValue` was wrongly counted as unenforced — it is enforced by field
   stripping in `utils/valueVisibility.js`, not by `authorize(...)`.
4. **A ratchet against the next dead permission.** `__tests__/permissionEnforcement.test.js`
   fails if a catalogued permission is read nowhere in the request path.
5. **The client permission test stopped being blind.** It now scans `screens/` as well as
   `app/` and `features/`, which dropped the unreferenced list from 51 to 42 without a
   single code change — those nine were already gated, just not counted.
6. **Search is discoverable.** The header carries a labelled trigger with the keycap the
   desk actually uses (`⌘K` on a Mac, `Ctrl K` elsewhere) instead of a bare glyph.

## Next, in order

1. **The 42 permissions the client never checks.** Each is either a button a screen should
   hide or a permission nobody needs. Work through them in the order the list holds them;
   the list may only shrink. *Done when* `tests/permissionUsage.test.cjs` holds an empty
   array and the test is deleted.

2. **API surface the client never calls: 523 operations against 358 call sites.** Not all
   of the gap is real — several operations serve the customer portal or integrations. The
   work is to classify each remaining path as *client screen*, *external caller* or
   *retire*, then build the screens for the first group and a tombstone for the third.
   *Done when* every documented operation is classified in `docs/OPERATION_COVERAGE.md`.

3. **`app/mr/doctors/[id].tsx` still owns its own layout.** It is the last screen outside
   the `features/<name>/<Name>Screen.tsx` pattern. *Done when* it lazy-imports a feature
   screen like every other route.

4. **Two invoice modals, one arithmetic.** The maths is shared (`utils/invoiceMath.ts`);
   the layout is still duplicated across 1,119 and 1,039 lines. *Done when* one component
   renders both with a `direction` prop and `tests/invoiceMath.test.cjs` still passes.

5. **Reanimated is imported but barely used.** Motion is the difference between a 2019
   admin panel and a current one. *Done when* table row entry, modal present/dismiss and
   tab change animate on the UI thread, with `useReducedMotion` honoured.

6. **Density and hierarchy pass on the four heaviest screens** (batch production, invoice
   form, stock ledger, MR dashboard): one primary action per screen, secondary actions in
   a menu, numbers right-aligned in a tabular face. *Done when* the UI conformance rules
   are extended with the three new rules and stay at zero deviations.

## Order, and why

1 and 2 first because they are truth-telling work: a permission matrix that overstates what
is enforced, and an API surface that overstates what is reachable, both mislead whoever
signs the release. 3 and 4 are structural cleanups that make 5 and 6 cheaper. 5 and 6 are
visible, so they come last — after the base stops moving.
