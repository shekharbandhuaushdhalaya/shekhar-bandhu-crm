# The customer portal: what exists, and the decision

The answer to finding F8 in `docs/CONNECTIVITY_AUDIT.md`. The server carries a customer portal;
nothing in this repository is a customer portal. This file records what the server actually
offers, what it would cost to finish, and the three options with a recommendation.

---

## 1. What exists on the server

| Route | Guard | What it does |
|---|---|---|
| `POST /api/portal/auth/login` | `publicTenant`, 20 requests a minute per window | Email and password against `Customer.passwordHash`, refuses a customer whose `portalEnabled` is false, returns a JWT with scope `customer-portal` |
| `GET /api/portal/me` | `authenticatePortalCustomer` | The signed-in customer |
| `GET /api/portal/dashboard` | same | Summary |
| `GET /api/portal/catalog`, `GET /api/portal/catalog/:id` | same | Products with a sellable-inventory filter: positive boxes, QC approved, not market-withheld, not expired |
| `GET /api/portal/invoices`, `GET /api/portal/invoices/:id/pdf` | same | The customer's invoices and their PDFs |
| `GET /api/portal/receivables-ageing` | same | Ageing buckets for that customer only |
| `GET /api/portal/orders`, `GET /api/portal/orders/:id/track` | same | Their orders and tracking |
| `POST /api/portal/orders`, `POST /api/portal/orders/:id/repeat` | same, idempotency-keyed | Raises an order through the same `createSalesOrder` the staff screen uses, at portal pricing |
| `GET /api/public/products`, `/queries`, `/orders` | `publicTenant` | Public catalogue, enquiry and order intake |
| `GET /api/public/batch-verification/:token`, `/pack-verification/:token` | `publicTenant` | The two verification pages the app does render |

The auth model is sound: a signed JWT, a scope check, the tenant read from the token rather than
the request, and `portalEnabled` plus firm match re-checked on every call
(`server/middleware/authenticatePortalCustomer.js`). Pricing goes through
`salesPricingService.resolvePrice` and `resolveScheme`, so a portal order is not priced by a
second code path.

## 2. What does not exist

- **No customer-facing front end.** `grep -rn "/api/portal" admin-crm` finds nothing; the only
  public pages in the app are the two token verification screens.
- **No customer onboarding.** Nothing creates a `passwordHash`, sends an activation link, or
  handles a password reset. An account has to be created by hand in the database.
- **No customer-portal test coverage in the client**, because there is no client.
- **`new_web_order` is emitted by nobody.** The event name is registered in
  `admin-crm/utils/appEventNames.ts`, so any screen that listened for it would wait forever.
  The portal's order route raises the order; nothing tells the staff app about it.
- **No complaint or product-query path from the portal to the CRM**, beyond
  `POST /api/public/queries`.

## 3. The three options

### A. Build the portal in this repository

A separate Expo web target or a second entry point, reusing the portal API. Cost is not the
screens; it is the account lifecycle (activation, reset, lockout), the price and scheme
visibility rules a customer may see, and the support burden of a second login for every
stockist. Estimate it as its own programme, not a task in this one.

Risk: two applications in one repository with different release cadences. The worktree, scope
and doc checks in this repository assume one app.

### B. Ship the portal as a separate application against the same API

The API is client-agnostic already: JSON, JWT, no staff-only assumptions in the portal routes.
A separate repository can release on its own schedule and can show a stockist a screen the
staff app has no reason to carry.

Cost: the API contract needs to be treated as public — versioned, documented, and changed with
notice. That is the real work, and it is worth doing only if a portal is genuinely wanted.

### C. Retire the routes

If no customer portal ships, `app.use('/api/portal', portalRoutes)` and
`app.use('/api/portal/auth', publicTenant, portalAuthRoutes)` are an authenticated attack
surface with no user: a login endpoint, a password hash column and a token scope, maintained
and tested for nothing. Retiring means deleting the two mounts, `server/routes/portal/`,
`server/middleware/authenticatePortalCustomer.js`, the portal tests and
`integration/customerPortalClient.js`.

Cost: if the answer changes in a year, the routes are in git history and the design is small.

## 4. Recommendation

**Keep the routes, and do not build the UI in this programme.** Then put a date on it: if no
portal programme has started within six months, take option C.

The reasoning: the routes cost little to keep mounted, they are guarded by a scope-specific JWT
that no other token can satisfy, and the pricing path is already the shared one. The thing that
makes them expensive is not the code, it is the belief that they are used. Two changes make that
belief checkable, and both are cheap:

1. **Emit `new_web_order` from the portal order route**, so the staff app has something to react
   to the first time a customer places an order, and so the event registry stops describing an
   event nothing emits.
2. **Record the portal's real usage** — a count of orders whose `orderChannel` is `portal` — in
   whatever the owner reads monthly. Zero forever is the signal for option C.

## 5. What this decision does not cover

- Whether portal prices may differ from staff prices. `resolvePrice` answers it today with the
  same rules; a business decision to show different prices is a separate change.
- Whether a stockist should see other stockists' schemes. It cannot today, because pricing is
  resolved for the signed-in customer.
- Payment inside the portal. Razorpay appears only in staff screens; a portal would need its own
  key handling and reconciliation.

---

## 6. The integration client, and who owns it

Option B needs a client the portal application can copy or depend on. That is
`integration/customerPortalClient.js`: about forty lines of `fetch`, no SDK, no generated types, and
the same `/api/portal/*` routes listed in §1. It is not used by `admin-crm/` and it is not on the
server's code path — it exists so the public portal can be built without importing the admin app's
React tree, router or theme.

**Owner.** `/integration/` is an entry in `.github/CODEOWNERS`, so a change to the portal client is
a reviewed change like any other. It should stay one file; if the portal grows past the calls it
carries, the right move is a second module in the same directory with its own owner entry.

**What keeps it honest.** `server/__tests__/portalClientContract.test.js` evaluates the real source
text (the file is an ES module for the portal's bundler, and `integration/` is outside both
packages, so it cannot be `require`d), stubs `fetch`, calls every method, and matches each
`method + path` against the routes declared in `server/routes/portal/portal.js` under the
`/api/portal` mount in `server/src/app.js`. The failure mode a hand-written client actually has is
a route renamed on one side only, and that is now a red test rather than a broken customer page.
The same test pins the bearer-token flow after login and the `{ error }` → thrown-message contract.

**What the client deliberately does not do.**

- **No retry or caching.** A portal page showing a stale balance is worse than one showing an
  error.
- **No token storage.** It takes a `tokenStore`; localStorage versus memory is the portal app's
  decision.
- **No pricing.** Totals come from the server, for the same reason the staff app lets the server
  compute them: two implementations of a price is one implementation of a dispute.
