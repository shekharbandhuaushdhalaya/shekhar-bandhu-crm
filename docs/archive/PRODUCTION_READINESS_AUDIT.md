# Production Readiness Audit
**Branch:** `audit/production-readiness`  
**Date:** 2026-12-07  
**Auditor:** Claude Sonnet 4.6 (manual code review, no agents)

This document lists every change required to make the CRM user-friendly and production-grade, grouped by priority. Each item is grounded in direct code inspection.

---

## Priority 1 — Correctness & Security (ship blockers)

### 1.1 Rate limiting is global without tenant fairness
**Implementation status (2026-12-07): Fixed in branch.** The API applies a 100-request/minute edge limiter keyed by client IP before body parsing. After JWT verification and active-firm membership resolution, authenticated requests also pass through a shared 600-request/minute limiter keyed by firm ID, so users within one firm share a quota and one firm's authenticated traffic cannot consume another firm's tenant quota.
**Files:** `server/server.js`, `server/middleware/authenticateJWT.js`.
**Operational note:** The global IP limiter remains intentionally shared as an edge-abuse control; the firm limiter provides tenant-level fairness. Tune both thresholds against production traffic and proxy configuration before go-live.

### 1.2 `alert()` used for permission errors — no UX, no mobile support
**Implementation status (2026-12-07): Fixed.** Permission-denied socket events use the shared toast.
**File:** `admin-crm/app/_layout.tsx` line 221  
`alert('You do not have permission to perform this action.')` is a native browser dialog that blocks the JS thread and has no styling.  
**Fix:** Replace with `useToast().showToast(...)` which is already wired everywhere else.

### 1.3 Native alert dialogs used for document and payment feedback
**Implementation status (2026-12-07): Fixed in branch.** The three document-opening flows use `Linking.openURL` with toast-based failure feedback. Payment creation and gateway settlement validation, success, and failure feedback in `app/payments.tsx` now use the shared toast system instead of browser/native `alert()` dialogs.
**Files:** `app/gst-returns.tsx`, `app/invoices/purchase.tsx`, `app/manufacturing/components/BatchProductionsTab.tsx`, `app/payments.tsx`.  
Listed in `ui-conformance-baseline.json` as `alert-alert` violations. `Alert.alert` is broken on web and shows an unstyled native dialog on mobile.  
**Fix:** Replace with `useToast` for feedback and `useConfirm` for destructive confirmations.

### 1.4 Raw `TextInput` from `react-native` in QC/GRN screens
**Implementation status (2026-12-07): Fixed in branch.** The listed GRN, incoming-QC, raw-material, finished-product-QC, and QC-signoff screens use the shared `AppTextInput` wrapper; the current `raw-textinput` conformance baseline is empty. This closes the raw-component violation. Label association is tracked separately in item 1.5 and should not be inferred solely from using the wrapper.
**Files:** `app/grn.tsx`, `app/incoming-qc.tsx`, `app/manufacturing/components/RawMaterialsTab.tsx`, `app/manufacturing/modals/FinishedProductQcModal.tsx`, `app/manufacturing/modals/QCSignoffModal.tsx`.

### 1.5 Hand-built labels in QC/GRN screens (accessibility gap)
**Implementation status (2026-12-07): Fixed for the audited fields.** GRN, incoming-QC, and QC-signoff input fields now use `FormField` (including conditional supplier-return fields, inspection evidence, QA disposition fields, and the warehouse selector), which associates labels and descriptions with their controls.
**Files:** `app/grn.tsx` (6), `app/incoming-qc.tsx` (5), `app/manufacturing/modals/QCSignoffModal.tsx` (7)  
`hand-label` violations: custom `<Text>` above inputs instead of `FormField`, meaning inputs have no programmatic label association.  
**Fix:** Wrap in `FormField` with the `label` prop. Screen readers cannot currently describe these fields.

### 1.6 Hard-coded hex colours in screen files
**Implementation status (2026-12-07): Phase 1 reviewed-screen work completed; continued coverage remains a maintenance task.** The unused campaign status palette was removed and the campaign status metrics now use `colors.success`, `colors.text.muted`, and `colors.purple`. The login screen's unused brand constants were removed and its heritage highlight now uses `colors.warning`. Purchase-invoice freight and print controls now use theme surface and primary tokens; the compliance screen's close and chip text colours now use theme tokens. The conformance baseline was reduced for both screens. Remaining colour drift includes 65 campaign preview hits (mostly platform mockup colours that need careful review), 10 dashboard/status hits after the chart extraction, and the other screens listed in `admin-crm/tests/ui-conformance-baseline.json`.
**Fix:** Replace product UI colours with `useTheme().colors` or `constants/theme`; retain legitimate third-party platform branding and print/PDF template colours.

### 1.7 MFA TOTP verification comparison
**Implementation status (2026-12-07): Fixed and regression-tested.** TOTP verification generates every permitted time-step with `speakeasy.totp()` and checks fixed-length values with `crypto.timingSafeEqual`. Tests cover a valid code, malformed input, a well-formed incorrect code, and the requirement to evaluate all three permitted time steps even when no candidate matches. Verified by backend Jest on the Phase 2 completion commit.

### 1.9 Credit/debit note print HTML accepts unescaped record content
**Implementation status (2026-12-07): Fixed and regression-tested.** Extracted the HTML escaping and signature-image source allowlist into `admin-crm/utils/printHtmlSecurity.ts`; the credit/debit-note print document uses these helpers for dynamic text and image attributes. Tests cover all HTML-sensitive characters, hostile markup, supported HTTPS/raster data URLs, and rejection of scriptable, SVG, malformed, protocol-relative and local-file sources.
**File:** `admin-crm/app/credit-notes.tsx` — `printCreditNote()`
Untrusted or editable party, invoice, reason, and firm-profile values were interpolated directly into a document written with `document.write()`, allowing markup/script injection in the print window.
**Fix:** Escape all dynamic text and validate image URL schemes before constructing the print document.

### 1.8 `console.log` socket connections in production
**Implementation status (2026-12-07): Fixed.** Connection and disconnect diagnostics are gated by `config.isDevelopment`.
**File:** `server/server.js` lines 159–160  
`console.log('⚡ Authenticated client connected...')` and disconnect log run on every WebSocket connect/disconnect, polluting production logs and leaking socket IDs.  
**Fix:** Gate behind `config.isDevelopment` or replace with structured logger at debug level.

---

## Priority 2 — UX / User-Friendliness

### 2.1 Raw `Modal` used in 32 places — inconsistent dismiss, no backdrop animation
**File:** `ui-conformance-baseline.json` — `raw-modal` violations across 29 files  
Modals in `campaigns`, `compliance`, `grn`, `incoming-qc`, `inventories`, `invoices`, `manufacturing`, `medicalreps`, `orders`, `parties`, `payments`, `products`, `profile`, `purchase-requisitions`, `queries`, `quotations` bypass the shared `AppModal` which provides consistent backdrop, dismiss, header, footer button layout, and Android back-handler.  
**Fix:** Progressively migrate raw `Modal` instances to `AppModal`. Manufacturing modals (BMR, BOM, CoA, etc.) and large full-screen forms are exempt per `UI_STANDARDS.md` and can be deferred.

### 2.2 Inconsistent list-screen creation actions
**Implementation status (2026-12-07): Partially standardized; original audit inventory was stale.** Contacts and credit notes already use `ListToolbar.primaryAction`; payments already uses `ListToolbar.renderActions` for its distinct receive, make, and gateway-settlement actions. The medical-representatives directory now exposes its permission-gated Add Representative action through `ListToolbar.primaryAction`. The QC-signoff modal action is an in-context manufacturing workflow control, not a list-toolbar action, and should be reviewed against the modal's own action layout rather than forced into this pattern.
**Implementation status (2026-12-07):** The stale baseline entries for contacts, credit notes, medical representatives, and payments have been removed; the QC-signoff modal's contextual action remains tracked separately. Re-run the conformance script in CI to verify the refreshed baseline against the current parser.

### 2.3 Password recovery flow is incomplete and stores reset codes unsafely
**Implementation status (2026-12-07): Fixed and regression-tested.** Reset codes are HMAC-hashed with the server secret, compared in constant time, expire after 15 minutes, are limited to five attempts, and are atomically consumed once. Responses do not reveal whether an account exists or return an email-derived token; production requests do not create a code when the email provider is unavailable. Regression tests cover expiry, incrementing a failed attempt without consuming the code, rejecting attempts at the limit, successful password replacement, session revocation, and replay rejection. The login recovery UI is implemented. The shared reset limiter is applied to both request and completion endpoints.
**Files:** `server/routes/auth/auth.js`, `server/models/Otp.js`, `server/__tests__/authErrors.test.js`, `admin-crm/app/login.tsx`

### 2.4 Loading skeleton adoption across list screens
**Implementation status (2026-12-07): Shared table loading state already implemented; screen-by-screen coverage review remains.** `DataTable` returns the shared `TableSkeleton` during initial loading and preserves the table layout. Screens using `DataTable` with `isLoading` therefore do not need to add a separate spinner. The shared `Skeleton` primitive also respects reduced-motion preferences. Remaining work is to identify list screens that bypass `DataTable` and use blank or spinner-only initial states, then migrate those selectively.
**Files:** `admin-crm/components/DataTable.tsx`, `admin-crm/components/TableSkeleton.tsx`, `admin-crm/components/Skeleton.tsx`.

### 2.5 Dashboard route is oversized — component extraction and maintainability
**Implementation status (2026-12-07): Substantially improved in Phase 1.** The route has been reduced from approximately 1,750 to 1,240 lines (about 29% smaller). Six stable widgets are now in dedicated modules: `DashboardPulseMetric.tsx`; `DashboardOverviewWidgets.tsx` (pipeline, activity feed, low-stock and expiry cards); and `DashboardFinancialWidgets.tsx` (monthly sales and ledger division charts). Regression tests assert that these widgets remain outside the route. Manufacturing, marketing and expiry data remain lazy-loaded by active section, and MR analytics retains request-sequence protection.
**Remaining:** The large manufacturing and marketing analytics tabs are still route-local and are candidates for later extraction; avoid changing their data/loading semantics during this reliability phase.
**File:** `admin-crm/app/index.tsx`.

### 2.6 Mobile "More" navigation needs discoverable workspace groups and child routes
**Implementation status (2026-12-07): Improved in Phase 1.** The shared sidebar now presents expandable workspace groups with permission-filtered child routes. The active group expands when the route changes; users can expand/collapse other groups independently. Group and child controls expose accessible labels and selected/expanded state. The same navigation structure is used by the mobile More drawer and desktop sidebar, avoiding divergent navigation models.
**File:** `admin-crm/components/Sidebar.tsx`.

### 2.7 Offline state is detected but never communicated to the user
**Implementation status (2026-12-07): Fixed in branch.** The authenticated workspace now shows an accessible, dismissible offline banner after the first connectivity event. The banner is hidden until network state is known, and it automatically clears when connectivity returns.
**File:** `admin-crm/app/_layout.tsx` — `NetInfo` drives the banner state; the existing sidebar connectivity indicator remains in place.

### 2.8 Search placeholder email is internal brand (`name@shekharbandhu.com`)
**Implementation status (2026-12-07): Fixed.** The login field uses a generic email prompt.
**File:** `admin-crm/app/login.tsx` line 227  
Looks unprofessional and leaks internal domain in the UI.  
**Fix:** Change to generic `you@example.com` or `Enter your email address`.

### 2.9 "Secure SSL Encrypted Gateway" footer text has no icon or substance
**Implementation status (2026-12-07): Fixed in branch.** The unsupported security-claim footer has been removed from `admin-crm/app/login.tsx`; the login screen no longer makes an unsubstantiated SSL/security claim.

### 2.10 `WorkspaceNavigation` tab strip repeats on every screen but is invisible on many routes
**Implementation status (2026-12-07): Already handled.** `WorkspaceNavigation` returns `null` when no matching navigation group exists or fewer than two permitted tabs remain, so it does not occupy layout space on unrelated routes.

### 2.11 Sticky headers on long data tables
**Implementation status (2026-12-07): Already handled for shared DataTable screens.** `DataTable` applies `stickyHeaderIndices` to its list layout when rendering tabular rows, keeping column headers visible during long-list scrolling. Mobile card layouts intentionally omit the table header. A separate back-to-top affordance remains a possible enhancement, not a blocker.
**File:** `admin-crm/components/DataTable.tsx`.

### 2.12 Contextual errors and request lifecycle handling
**Implementation status (2026-12-07): In progress.** Sales Intelligence surfaces API failures in a retryable error state and guards overlapping dashboard and Customer 360 requests against stale responses and unmounts. The dashboard's MR & Field analytics tab now sequences requests and invalidates pending work when the date range changes or the tab unmounts, preventing stale results and post-unmount state updates. Receivables Ageing now shows a retryable workspace error on initial-load failure, retains an inline alert when a refresh fails after data is loaded, and uses shared toast feedback for pagination and bill-allocation validation/API failures instead of blocking native alerts. AI Analytics now prevents duplicate submissions while a query is pending, disables quick prompts and the composer during the request, ignores stale responses, and invalidates in-flight work on unmount. Its settings load and API-key save paths also avoid updating state or showing feedback after the screen has unmounted. Purchase Requisitions now guards duplicate review and draft-save actions and prevents stale quotation-selection responses from updating a closed or superseded quotation view. Dashboard pull-to-refresh is now single-flight, reports connection/refresh failures, and checks component mount state before changing refresh/error state; the dashboard's deferred timer and request sequence are invalidated on unmount. Continue reviewing other screens for actionable fallback messages and stale-response protection. Warehouse management now sequences postal-PIN lookups so an older response cannot overwrite a newer/manual address, ignores lookup results after the modal closes, and blocks duplicate save/delete submissions. The MR My Day workboard now invalidates representative and workboard requests on unmount so late responses cannot update a departed screen. GRN list requests now invalidate superseded loads during filter/page changes and on unmount; GRN detail and supplier-return lookups are sequenced so an older opened record cannot overwrite a newer selection or a closed modal. Incoming-QC list and pagination requests are invalidated when the screen unmounts. Compliance module and warehouse requests now have independent sequence guards and unmount cleanup, and partial-load failures expose a real retry action. Medical Representatives now invalidates product, representative, portfolio/activity, dashboard and refresh work on unmount; stale errors and loading-finalizers cannot overwrite a newer screen state. Campaign list pagination and social-account requests are also invalidated on effect cleanup. Orders already sequences list loads and removes socket listeners on unmount.
**Files:** `admin-crm/app/sales-intelligence.tsx`, `admin-crm/app/ageing.tsx`, `admin-crm/app/ai-analytics.tsx`, `admin-crm/app/inventorydispatch.tsx`, `admin-crm/app/purchase-requisitions.tsx`, `admin-crm/app/inventories.tsx`, `admin-crm/app/mr-my-day.tsx`, `admin-crm/app/grn.tsx`, `admin-crm/app/incoming-qc.tsx`, `admin-crm/app/compliance.tsx`, `admin-crm/app/medicalreps.tsx`, and `admin-crm/app/campaigns.tsx`. Inventory Dispatch now reports status-update and delete failures through shared toast feedback, confirms successful actions, and guards duplicate status submissions with modal loading/disabled states. Purchase Requisitions guards duplicate review/draft actions and ignores stale quotation responses.

---

## Priority 3 — Performance

### 3.1 Dashboard initial-load and analytics request volume
**Implementation status (2026-12-07): Partially addressed.** The overview uses a critical-path load followed by coalesced deferred summary requests. Manufacturing, marketing and expiry analytics are fetched only when their corresponding section is active. MR analytics is separately loaded when its tab is mounted. Dashboard requests ignore superseded responses, pending deferred timers are cancelled on unmount, and pull-to-refresh now prevents overlapping refreshes and avoids state updates after unmount. Date-range changes for manufacturing and payment analytics are still immediate; add a measured debounce only if request telemetry or profiling demonstrates repeated calls during rapid selection.
**File:** `admin-crm/app/index.tsx`

### 3.2 `api.clearCache(pattern)` invalidates entire cache on every socket event
**Implementation status (2026-12-07): Fixed in branch.** Socket events still notify their listeners immediately, but cache invalidations are now coalesced for 500 ms per cache pattern. Bursts affecting the same data set trigger one invalidation rather than repeated network refetches. Pending timers are cleared when the layout unmounts.
**File:** `admin-crm/app/_layout.tsx`

### 3.3 `Sidebar` re-renders on every route change — no memoisation
**Implementation status (2026-12-07): Fixed in branch.** `Sidebar` and the layout's `TopHeader` are now wrapped in `React.memo`. The drawer open/close callbacks passed to the header/navigation are stabilized with `useCallback`, so parent layout renders do not invalidate memoization solely because callback identities changed.
**Files:** `admin-crm/components/Sidebar.tsx`, `admin-crm/app/_layout.tsx`.

### 3.4 Server: no DB index verification on startup in development
**Implementation status (2026-12-07): Fixed in branch.** Development startup now launches the existing index verification script as a bounded child process after the HTTP server begins listening. Missing or mismatched indexes are logged as warnings without blocking the application; the check is development-only and has a 30-second timeout.
**File:** `server/server.js`; reuses `server/scripts/verify-indexes.js`.


### 3.5 Images served with `maxAge: '1d'` but no content-hash in filenames
**Implementation status (2026-12-07): Fixed in branch.** `/uploads` now sends `Cache-Control` with `max-age=0` and explicitly retains ETag/Last-Modified validators. Browsers and intermediaries must revalidate cached uploads, preventing a replaced file at the same URL from remaining fresh for a full day. This trades some cache efficiency for correctness until uploads use content-addressed names.
**File:** `server/server.js`.

---

## Priority 4 — Code Quality & Maintainability

### 4.1 Duplicate file names with trailing space (`Dockerfile 2`, `.dockerignore 2`, font license files with ` 2` suffix)
**Implementation status (2026-12-07): Fixed in branch.** Removed six duplicate files: the extra Dockerfile, extra .dockerignore, and four duplicate Inter/Manrope license files. The canonical Dockerfile (Node 24) and original ignore/license files remain.
**Verification:** The duplicates were identified from the Git tree; each font/ignore duplicate had the same blob as its canonical file. The duplicate Dockerfile was an obsolete Node 20 copy superseded by the canonical Node 24 Dockerfile.

### 4.2 `any` types used extensively — TypeScript strictness is low
**Files:** `_layout.tsx` (`user: any`, `socket.user`, `socket.firmId`), `index.tsx` (`mfgAnalytics: any`), sidebar (`state: any`, `navigation: any`).  
`any` defeats TypeScript and hides bugs.  
**Fix:** Define proper interfaces for `AuthUser`, `SocketUser`, `MfgAnalytics`, and `TabBarState`. Enable `"strict": true` in `tsconfig.json` incrementally.

### 4.3 `useEffect` missing dependency in `FullMrAnalyticsTab`
**File:** `admin-crm/app/index.tsx` line 560  
`useEffect(() => { loadData(); }, [loadData])` — `loadData` is defined with `useCallback([dateRange])` but `setLoadError` is captured from the outer scope without being listed.  
**Fix:** Add `setLoadError` to the `useCallback` dependency array (or move it inside).

### 4.4 Regex in `getMonthlySalesByFinancialYear` uses escaped backslash incorrectly
**Implementation status (2026-12-07): Fixed.** Financial-year parsing uses `/FY (\d{4})/`.
**File:** `admin-crm/app/index.tsx` line 278  
`const match = activeFY.match(/FY (\\d{4})/)` — the double-backslash in a regex literal is a literal backslash followed by `d`, not `\d`. The regex never matches.  
**Fix:** Change to `/FY (\d{4})/` (single backslash in a regex literal).  
**Impact:** The monthly sales bar chart currently always falls back to `currentFYStart` and never parses a selected year. This is a silent data-display bug.

### 4.5 `socket.off(eventName)` removes all listeners, not just the one added
**Implementation status (2026-12-07): Fixed.** Socket cleanup removes only the exact handler registered by this layout.
**File:** `admin-crm/app/_layout.tsx` line 322  
`socket.off(eventName)` without passing the handler reference removes every listener for that event, including any added by other components.  
**Fix:** Store the handler reference when adding and pass it to `socket.off` on cleanup.

### 4.6 `DeviceEventEmitter` used as a cross-component bus — not type-safe
**File:** `_layout.tsx` throughout  
`DeviceEventEmitter.emit('global_loader', ...)` and `DeviceEventEmitter.emit('open_global_search')` are stringly typed and can silently break if the event name changes.  
**Fix:** Define an event-type registry and use a typed event bus (e.g. a small Zustand store or a typed `EventEmitter` wrapper).

### 4.7 `server/server.js` is a 500+ line God file
All Express setup, socket.io config, middleware, route mounting, DB connection, and process handlers are in one file.  
**Fix:** Extract into `src/app.js` (middleware + routes), `src/socket.js` (socket config), and `src/db.js` (MongoDB connection). `server.js` becomes a thin entrypoint.

### 4.8 `UI_STANDARDS.md` conformance has 100+ outstanding violations
The `ui-conformance-baseline.json` documents real drift between the standard and what ships. 74 hard-coded colours in `campaigns.tsx` alone.  
**Fix:** Run `node scripts/ui-conformance.cjs --update` after each fix to ratchet the baseline downward. Set a CI gate that fails if the count increases.

---

## Priority 5 — Accessibility

### 5.1 Login form: pressing Enter on Email field submits form, not tab-to-next
**File:** `admin-crm/app/login.tsx` line 235  
`onSubmitEditing={() => handleLogin()}` submits immediately on the email field. Expected behaviour: move focus to the password field.  
**Fix:** Add a `ref` to the password input and call `passwordRef.current?.focus()` on email submit.

### 5.2 Role badge in header uses uppercase `user.role.toUpperCase()` with no accessible label
**Implementation status (2026-12-07): Fixed in branch.** `StatusPill` now accepts an optional accessible label, and the header announces the role as a phrase (for example, “Role: admin”) rather than relying on the visually uppercased badge text.
**Files:** `admin-crm/components/WorkspacePrimitives.tsx`, `admin-crm/app/_layout.tsx`.

### 5.3 Dark mode — several hard-coded colours have insufficient contrast in dark theme
Identified from `ui-conformance-baseline.json`: `app/login.tsx` has 3 hard-coded colours (`BRAND_GREEN`, `BRAND_GOLD`, `CREAM_BG`) that are only suitable for light mode. The left art panel uses a dark overlay but the text is `#ffffff` on the brand's dark forest green — passable but not tested.  
**Fix:** Remove inline constants and use `colors.primary`, `colors.text.primary` etc. from `useTheme()`.

---

## Priority 6 — Missing Production Infrastructure

### 6.1 No `CHANGELOG.md` or versioning scheme
**Implementation status (2026-12-07): Changelog convention added; versioning baseline already exists.** Both `admin-crm/package.json` and `server/package.json` already declare version `1.0.0`, providing a Semantic Versioning baseline for the separately packaged frontend and backend. Added a root `CHANGELOG.md` using Keep a Changelog structure with an `[Unreleased]` section summarizing the production-readiness work on this branch and explicitly warning that it is not release certification.
**Remaining:** Establish a release process that increments the relevant package version(s), moves reviewed Unreleased entries into a dated release section, and creates matching Git tags/releases.

### 6.2 No health check endpoint exposed for load balancers
**Implementation status (2026-12-07): Verified in branch.** Unauthenticated `GET /api/health` provides process liveness and reports database state; `GET /api/ready` returns HTTP 503 until MongoDB is connected and HTTP 200 when ready. Unit tests cover both connected and disconnected readiness plus liveness metadata.
**Files:** `server/server.js`, `server/utils/healthChecks.js`, `server/__tests__/healthChecks.test.js`.


### 6.3 No `robots.txt` or `meta noindex` on the admin app
**Implementation status (2026-12-07): Fixed in branch.** Added `admin-crm/public/robots.txt` with `Disallow: /`; Expo web exports copy public assets into the web output. This is crawler guidance, not access control: the app and API must continue enforcing authentication and authorization independently.

### 6.4 Content Security Policy was not configured at the web-hosting layer
**Implementation status (2026-12-07): Report-only policy added to Vercel and Nginx frontend deployments.** The Express service is an API (JSON responses and Socket.IO), while the browser document is served by the frontend host; setting Helmet's document CSP on API responses would not protect the hosted Expo web app. Added a report-only policy to `admin-crm/vercel.json` and `admin-crm/nginx.conf`, including restrictive defaults, no objects/frames, same-origin base/form actions, and explicit image/font/connect allowances for deployed API and WebSocket origins. Inline scripts/styles remain allowed for Expo's generated web output, so this is a monitoring baseline rather than a final strict policy. Nginx's immutable asset location receives the CSP header explicitly because its local `add_header` directives override inherited server-level headers.
**Remaining:** Deploy to each hosting target, inspect browser CSP violations/console across login, dashboards, uploads, print/export and Socket.IO flows, then tighten directives (especially inline script/style and external `https:`/`wss:` allowances) before enforcing the policy. Do not switch to enforcement without validating the actual deployed origin and dependencies.
### 6.5 No error tracking / crash reporting integrated
**Implementation status (2026-12-07): Partially improved; remote crash reporting remains outstanding.** The frontend `ErrorBoundary` now emits a sanitized structured diagnostic (error name and React component stack) to the host console before invoking its optional `onError` callback; it deliberately omits error messages and stack traces from production logs because they may contain request or user data. A regression test covers the logging contract and confirms that the error message is not emitted. The server already writes structured request-error diagnostics and fatal process-handler events to stdout/stderr, with production HTTP responses hiding internal 5xx details. Repository inspection found no Sentry/Datadog SDK or existing monitoring provider in either frontend or server dependencies. A true remote integration is not claimed: it requires selecting/configuring a provider, adding its SDKs and lockfile changes, supplying DSNs/keys through deployment secrets, and verifying source-map/release and privacy settings.
**Files:** `admin-crm/components/ErrorBoundary.tsx`, `admin-crm/tests/errorBoundary.test.cjs`, `server/server.js`, `server/utils/processErrorHandlers.js`.
**Remaining:** Integrate a supported remote provider for both Expo web/native and Node server, configure deployment secrets and release/source-map upload, then verify captured exceptions and alert routing in staging.


### 6.14 Batch-number QR label and public traceability

**Implementation status (2026-12-07): Implemented in repository; staging UAT remains required.** The manufacturing release path issues a deterministic firm-and-batch-scoped QR only after a completed batch has recorded finished-product QC approval and a separate independent market-release identity/timestamp. The generated label is included in the BMR HTML/PDF and native print layout. Opening/reprinting the BMR retries QR issuance if rendering was unavailable at release time. The public scan route resolves the token hash in the configured public-tenant context and displays the consumer-facing medicine allowlist, batch number, manufacturing/expiry dates and manufacturer details. Expiry, recall and revocation override the positive verification status. The database stores only the token hash; the raw token is embedded in the QR URL. A QA-authorized revocation endpoint requires a substantive reason.

**Security and UAT caveat:** The implementation deliberately gates issuance more strictly than QC signoff alone: the independent market release must also be complete. This prevents a QC-approved but unreleased batch from appearing market-verified. The public page verifies the manufacturer's batch record; it does not authenticate an individual serialized pack or replace statutory labelling/certification. The BMR HTML print template now escapes dynamic batch, product, firm, ingredient, stage, QC and signature values; it validates the generated QR image data URL and keeps the signed BMR available if QR rendering fails (the next BMR retrieval retries issuance). Complete the staging scan, cross-tenant isolation, expiry/recall/revocation and printed-BMR checks in `docs/archive/production-readiness-uat-and-batch-rehearsal.md` before production use.

**Files:** `server/services/batchVerificationQr.js`, `server/routes/manufacturing/batchProductions.js`, `server/routes/public/batchVerification.js`, `server/models/BatchProduction.js`, `admin-crm/components/PublicBatchVerificationScreen.tsx`, `admin-crm/app/manufacturing/modals/BMRReportModal.tsx`, `server/__tests__/batchVerificationQr.test.js`, `server/__tests__/batchVerificationQrIssuance.test.js`, `docs/archive/BATCH_QR_TRACEABILITY.md`.

### 6.7 Production-readiness branch was excluded from automated workflows
**Implementation status (2026-12-07): Fixed in branch.** The quality, CodeQL and dependency/secret security workflows only subscribed to `main`, `work/**`, `project/**` and `refactor/**`; the active `audit/production-readiness` branch therefore received no automatic push or pull-request runs. Added `audit/**` to both push and pull-request branch filters in all three workflows. A successful run is still required to verify the change and the application itself.
**Files:** `.github/workflows/quality.yml`, `.github/workflows/codeql.yml`, `.github/workflows/security-audit.yml`.

### 6.6 Backup automation and retention require protected deployment configuration
**Implementation status (2026-12-07): Repository automation implemented; environment activation and restore evidence remain outstanding.** Added `server/utils/backupRetention.js` and `npm run prune:backups`, which only prunes timestamped archives after checksum verification, preserves unverifiable files, and requires explicit production confirmation. Added `.github/workflows/encrypted-database-backup.yml` to run daily on a dedicated self-hosted Linux backup runner, create/checksum a MongoDB archive, replicate it through an rclone `crypt` remote, verify the uploaded copy, retain 30 local verified archives and apply 45-day remote age retention. Failed jobs open a deduplicated GitHub issue; a subsequent verified success closes it. Activation requires the dedicated runner label, `mongodump`/`rclone`, `MONGODB_URI` and `RCLONE_CONFIG_BASE64` secrets, and `RCLONE_REMOTE_PATH` repository variable. No actual off-site backup or restore drill is claimed until that infrastructure is configured and evidence is attached.
**Files:** `.github/workflows/encrypted-database-backup.yml`, `server/scripts/backup-database.js`, `server/scripts/verify-backup.js`, `server/scripts/prune-backups.js`, `server/utils/backupRetention.js`, `server/utils/backupIntegrity.js`, `server/__tests__/backupRetention.test.js`, `docs/OPERATIONS.md`.

---

## Phase 2 completion verification

**Status: Complete — repository-level exit criteria satisfied on `10b3fb6c68473a22e0e17714016a9402e0ad3575`.**

Commit `10b3fb6c68473a22e0e17714016a9402e0ad3575` passed all three GitHub Actions workflows: project quality run `47857014638`, CodeQL run `47857014940`, and dependency/secret security run `47857014561`. Backend ESLint and Jest passed (204 suites, 1,059 tests); frontend TypeScript, frontend unit tests and web export passed; CodeQL analysis and the zero-open-alert gate passed; both npm dependency audits and Gitleaks passed.

Focused security regression coverage now includes MFA TOTP comparison and time-window behavior, print HTML escaping/signature URL validation, and password-reset expiry, failed-attempt counting, maximum-attempt handling, successful completion, session invalidation and one-time use. The QR-on-BMR traceability feature was delivered separately and is tracked in section 6.14; its deployed UAT and regulatory labelling review remain release gates.

---

### 6.13 Phase 2 security regression completion

**Implementation status (2026-12-07): Phase 2 complete — repository-level exit criteria satisfied.** Added focused tests for valid, malformed and incorrect six-digit TOTP codes and verifies that all permitted time steps are evaluated. Extracted credit/debit-note print HTML escaping and signature-image URL validation into `admin-crm/utils/printHtmlSecurity.ts`, with direct regression coverage for HTML-sensitive characters, hostile markup, allowed HTTPS/raster data URLs, and rejected scriptable/SVG/malformed/local-file sources. Password-reset regression coverage now verifies expiry, failed-attempt counter increments, the maximum-attempt response, successful password replacement, refresh-session revocation, and replay rejection.

**Final code verification commit:** `10b3fb6c68473a22e0e17714016a9402e0ad3575`. Backend ESLint/Jest passed (204 suites, 1,059 tests); frontend TypeScript, frontend unit tests and web export passed; CodeQL analysis and zero-open-alert enforcement passed; both npm dependency audits and Gitleaks passed. Workflow runs: project quality `47857014638`, CodeQL `47857014940`, dependency/secret security `47857014561`.

**Files:** `server/__tests__/mfaErrors.test.js`, `server/__tests__/authErrors.test.js`, `admin-crm/utils/printHtmlSecurity.ts`, `admin-crm/tests/printHtmlSecurity.test.cjs`, `admin-crm/scripts/test-frontend.cjs`, and `admin-crm/app/credit-notes.tsx`.



### 6.15 Phase 3 repository implementation and CI verification

**Implementation status (2026-12-07): Repository-controlled work implemented and CI-verified; live deployment evidence remains outstanding.** Added checksum-verified local backup retention (npm run prune:backups) and a daily encrypted MongoDB backup workflow using a dedicated self-hosted Linux runner, an rclone crypt remote, remote copy verification, 30 local verified restore points, 45-day remote age retention, and deduplicated GitHub issue failure/recovery alerts. Added explicit runner/secret/variable requirements and operational instructions. Added Vercel/Nginx report-only CSP header regression tests, BMR print HTML escaping and QR image source validation, and a release/rollback runbook. Existing health/readiness endpoints and production health/deployment-gate monitoring are retained.

**Final implementation verification commit:** 0fbdb015cf23402038b1d589d1ea71d7390ccce4. All three workflows passed on this exact commit: project quality 47863683713, CodeQL 47863683606 (including the zero-open-alert gate), and dependency/secret security 47863683497. Backend ESLint and Jest passed (206 suites, 1,067 tests); frontend TypeScript, 131 frontend tests and web export passed; both dependency audits and Gitleaks passed.

**External completion gates:** The backup runner, mongodump/rclone tools, MONGODB_URI and RCLONE_CONFIG_BASE64 secrets, RCLONE_REMOTE_PATH variable, provider-side storage and alert subscriptions must be configured before scheduled backups execute. A remote error-monitoring provider has not been selected or configured; DSNs, SDK/lockfile integration, source-map/release configuration and event-delivery verification remain outstanding. Live CSP inspection/enforcement, production health-alert delivery to a named on-call owner, real off-site backup and restore-drill evidence, staging UAT, and approved release/deployment IDs remain deployment/operator tasks. Do not declare full production readiness until those records are attached.

**Files:** .github/workflows/encrypted-database-backup.yml, server/utils/backupRetention.js, server/scripts/prune-backups.js, server/__tests__/backupRetention.test.js, admin-crm/tests/deploymentSecurityHeaders.test.cjs, admin-crm/tests/bmrPrintSecurity.test.cjs, admin-crm/app/manufacturing/modals/BMRReportModal.tsx, docs/OPERATIONS.md, docs/RELEASE_AND_ROLLBACK.md.

## Summary Table

| # | Area | Items | Effort |
|---|---|---|---|
| P1 | Correctness & Security | 9 | Medium–High |
| P2 | UX / User-Friendliness | 12 | Medium |
| P3 | Performance | 5 | Low–Medium |
| P4 | Code Quality | 8 | Medium |
| P5 | Accessibility | 3 | Low |
| P6 | Production Infrastructure | 6 | Low–Medium |
| **Total** | | **43 items** | |

---

## Quick wins (can be fixed in one session)

1. `alert()` → `useToast()` in `_layout.tsx` (P1.2)
2. Delete `Dockerfile 2`, `.dockerignore 2`, font `* 2` duplicates (P4.1)
3. Fix regex in `getMonthlySalesByFinancialYear` — silent chart bug (P4.4)
4. Fix `socket.off` to pass handler reference (P4.5)
5. `console.log` socket events gated by env (P1.8)
6. Login email field `onSubmitEditing` → focus password (P5.1)
7. Change login placeholder email to generic (P2.8)
8. Remove/improve "Secure SSL" footer text (P2.9)
9. `Alert.alert` → `useToast`/`useConfirm` in 3 files (P1.3)
10. Add `React.memo` to Sidebar and TopHeader (P3.3)


### 6.8 Frontend TypeScript gate exposed missing component and platform imports
**Implementation status (2026-12-07): Fixed and CI-verified.** The first push-triggered quality/security runs exposed three TypeScript errors: `WorkspaceError` was used by Receivables Ageing without being imported, and `Alert.prompt` was referenced in the GST Returns and purchase-invoice attachment flows after the React Native `Alert` import had been removed. Restored the shared `WorkspaceError` import and the required React Native `Alert` imports. The Phase 1 verification commit passed frontend typecheck, frontend tests and web export in GitHub Actions.
**Files:** `admin-crm/app/ageing.tsx`, `admin-crm/app/gst-returns.tsx`, `admin-crm/app/invoices/purchase.tsx`.

### 6.9 Frontend UI-conformance tests were stale after component extraction and found inconsistent add/label controls
**Implementation status (2026-12-07): Corrected and CI-verified.** The dashboard pulse metric was extracted to its own component, but its accessibility regression test still searched for the function declaration inside the route file. Updated the test to inspect the extracted component directly while retaining route-permission and destination assertions against the route. The same run surfaced genuine UI-standard deviations in login, contacts, credit/debit notes and payments. Migrated these to shared `FormField`/`WorkspaceButton` controls; also made the medical sample quantity increment control explicitly accessible. The Phase 1 verification commit passed frontend tests, web export and Expo tooling verification in GitHub Actions.
**Files:** `admin-crm/tests/dashboardDrilldowns.test.cjs`, `admin-crm/app/login.tsx`, `admin-crm/app/contacts.tsx`, `admin-crm/app/credit-notes.tsx`, `admin-crm/app/medicalreps.tsx`, and `admin-crm/app/payments.tsx`.

### 6.10 Phase 1 dashboard, navigation and screen-lifecycle completion
**Implementation status (2026-12-07): Implemented and CI-verified.** Extracted six dashboard widgets into dedicated component modules and added regression tests for the component boundary. Reduced the UI-conformance dashboard colour baseline only after confirming the current scanner count fell from 18 to 10; no baseline entries were added. Reworked the shared Sidebar into expandable workspace groups with permission-filtered child routes and accessible expanded/selected state. Added sequence and unmount guards for Compliance, Medical Representatives and Campaigns, plus an actionable retry control for partial Compliance data-load failures. Added focused regression coverage for dashboard extraction, operational-screen request lifecycles, and navigation permissions. The final Phase 1 branch commit `5bdc05057139e09bd0bf250787ac0ae763263d9d` passed all three GitHub Actions workflows: project quality (including backend lint/Jest and frontend typecheck/tests/web export), CodeQL, and dependency/secret security (including both npm audits and Gitleaks).
**Files:** `admin-crm/app/index.tsx`, `admin-crm/components/dashboard/DashboardOverviewWidgets.tsx`, `admin-crm/components/dashboard/DashboardFinancialWidgets.tsx`, `admin-crm/components/Sidebar.tsx`, `admin-crm/app/compliance.tsx`, `admin-crm/app/medicalreps.tsx`, `admin-crm/app/campaigns.tsx`, `admin-crm/tests/dashboardDrilldowns.test.cjs`, `admin-crm/tests/screenReliability.test.cjs`, and `admin-crm/tests/ui-conformance-baseline.json`.

### Phase 1 accepted follow-ups (not release blockers)
- The raw-Modal baseline remains in place for legacy workflow dialogs; image previews, the global loading overlay, navigation drawer and full-screen manufacturing/BMR forms are intentional native-modal cases. Migrate remaining ordinary forms incrementally after each modal's keyboard, backdrop, Android-back and submit semantics are reviewed.
- Shared `DataTable` screens use `TableSkeleton`; custom list implementations still need a separate screen-by-screen loading-state inventory.
- Hard-coded colours retained for platform-branded campaign previews and a small number of dashboard/status treatments remain documented in the UI-conformance baseline; do not replace legitimate third-party brand colours with arbitrary theme tokens.
- The large manufacturing and marketing analytics tab bodies remain candidates for future dashboard extraction; Phase 1 extracts the reusable overview and financial widgets without changing those workflows.


### 6.11 Phase 2 authentication and payment-gateway error handling
**Implementation status (2026-12-07): Implemented and CI-verified on `f726884fd9f88650a11c2ba2aadd8577b38f62e8`.** Added a shared 10-attempt / 15-minute IP rate limit to MFA login verification, MFA setup verification and self-service MFA disable to reduce six-digit TOTP brute-force exposure. Added a regression test that confirms the 11th MFA verification request is rejected. Also rate-limited forgot-password and reset-password requests to five attempts per 15 minutes per client IP, with a regression test confirming the sixth request is rejected. Payment gateway order creation, payment verification and webhook handlers now return controlled client-facing errors rather than exposing provider, database or internal exception messages; webhook failure state records a controlled code. Added a regression test proving payment-posting infrastructure details are not reflected in the API response. Existing controls reviewed in this pass include tenant-scoped public batch verification with a consumer-field allowlist, production fail-closed public tenant configuration, image magic-byte validation, firm membership checks, and atomic refresh-token rotation.
**Files:** `server/routes/auth/mfa.js`, `server/__tests__/mfaErrors.test.js`, `server/routes/finance/paymentGateway.js`, and `server/__tests__/paymentGateway.test.js`.
**Verification:** GitHub Actions run `47854404478` passed backend ESLint and Jest (204 suites, 1,052 tests), frontend TypeScript/unit tests/web export; CodeQL run `47854404618` passed analysis and the `Enforce zero open CodeQL alerts on this branch` gate; dependency/secret run `47854404477` passed both npm audits and Gitleaks. The remaining focused regression gaps were subsequently closed and the complete Phase 2 exit criteria were verified in section 6.13.


### 6.12 Phase 2 CI verification and geofencing test isolation
**Implementation status (2026-12-07): CI green on the current branch head.** The sole remaining Jest failure on the previous commit was a geofenced MR visit test timing out while its post-creation Permanent Journey Plan lookup used an unmocked model. The test now mocks the non-blocking PJP lookup. Commit `f726884fd9f88650a11c2ba2aadd8577b38f62e8` passed all three workflows: backend ESLint/Jest (204 suites and 1,052 tests), frontend TypeScript/unit tests/web export, CodeQL analysis with zero-open-alert enforcement, both npm dependency audits and Gitleaks.


---

### 6.16 Real-world scenario audit — new end-to-end pass

**Status (2026-12-07): In progress.** The previous production-readiness phases established repository controls and CI gates. This additional pass tests whether those controls preserve business invariants during realistic daily operations, concurrency, invalid references, partial failures, retries and recovery. The scenario matrix and evidence rules are maintained in [`docs/archive/REAL_WORLD_SCENARIO_AUDIT.md`](REAL_WORLD_SCENARIO_AUDIT.md).

**Implemented in this pass:** Quality audit creation now verifies that the referenced warehouse-backed manufacturing location belongs to the active tenant, all assigned auditors are active members of the authenticated firm, and a training-record operator is an active member before resolving their global User identity. Added focused helper tests for active membership, missing membership, missing firm context and tenant-scoped warehouse existence. These changes are committed on `audit/production-readiness`; CI verification is pending.

**Additional implementation in this pass:** Inventory reconciliation now uses tenant-scoped MongoDB union/group pipelines instead of materializing all stock slots in Node.js memory. It detects both stored-only and ledger-only lots, enables aggregation disk use, returns bounded discrepancy details with complete counts, and sets `complete:false`, `truncated:true`, and `ok:false` when the response cap is exceeded. Focused regression tests cover matching, stored-only, ledger-only, raw-material-only, cross-firm and truncated scenarios. CI and production-like query-plan verification are pending.

**Idempotency recovery improvement:** Added a `needs_review` outcome for processing records older than 15 minutes. The middleware does not automatically replay a possibly committed stock/finance mutation; it returns `IDEMPOTENCY_OUTCOME_UNKNOWN` and requires reconciliation. Supplied malformed keys now return HTTP 400 instead of bypassing idempotency. Focused recovery tests have been added. CI is pending, and a controlled operator workflow for reviewing/resolving these records remains outstanding.
**Payment gateway hardening:** Checkout verification now calls Razorpay's fixed API endpoint and requires the provider payment to be captured, match the CRM order, use INR and include a valid captured amount. The full captured amount is posted; any excess remains unallocated customer credit instead of being silently truncated. The undeclared runtime SDK import was removed in favor of native fetch. Webhook events now have a processing timestamp and attempt token so failed or stale events can be claimed safely; older attempts cannot overwrite a newer claim. An `order.paid` payload without a payment entity is recorded as ignored, so the Razorpay dashboard must also deliver `payment.captured`. Focused tests were added; CI and live sandbox delivery evidence are pending.

**Scope:** Tenant/reference integrity, separation of duties, concurrent inventory and finance mutations, GRN/returns, manufacturing and QC state transitions, public QR edge cases, offline retries, bounded reporting, and restore/release drills. Repository CI and real staging evidence are recorded separately; this pass does not imply AYUSH/GMP/legal certification or production deployment approval.
