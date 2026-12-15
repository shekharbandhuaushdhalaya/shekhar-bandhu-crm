# The three tokens

The product has exactly three pieces of authentication material and one piece of
anti-forgery reasoning. Each lives somewhere different, on purpose, and the reasons
are the part that is easy to lose.

## 1. Access token — a JWT, never in a cookie

| | |
|---|---|
| Issued by | `POST /api/auth/login`, `POST /api/auth/mfa/verify`, `POST /api/auth/refresh` |
| Lifetime | `ACCESS_TOKEN_TTL`, 30 minutes by default (`server/src/config.js`) |
| Travels as | `Authorization: Bearer <jwt>` |
| Web storage | **memory only** — a `Map` in `admin-crm/utils/storage.ts`, never `localStorage` |
| Native storage | the device keychain via `expo-secure-store`, falling back to AsyncStorage only when the keychain is unavailable or the device is locked |

Why memory-only on web: anything in `localStorage` is readable by any script that
manages to run on the origin, so a single XSS turns a 30-minute token into a
persistent one. In memory it dies on reload, and a reload re-mints it from the
refresh cookie.

Why a header and not a cookie: a credential in a header cannot be attached by a
cross-site form post, so the API's state-changing routes are not reachable from
another origin even if the browser has the refresh cookie.

## 2. Refresh token — an httpOnly cookie on web, the keychain on native

| | |
|---|---|
| Issued by | the same three endpoints, alongside the access token |
| Lifetime | `REFRESH_TOKEN_TTL_DAYS`, 30 days by default |
| Web storage | cookie `sb_rt`, `httpOnly`, `SameSite=Lax`, `Secure` in production, `Path=/api/auth` |
| Native storage | `vp_crm_refresh_token` in the keychain (`admin-crm/utils/auth.tsx`) |

The cookie is defined once, in `server/utils/refreshCookie.js`, and every writer
goes through it. Three attributes carry the design:

- `httpOnly` — page JavaScript cannot read it, so XSS cannot exfiltrate it.
- `Path=/api/auth` — it is not sent with the 99% of requests that are not auth
  requests, which removes it from the blast radius of any accidental logging.
- `SameSite=Lax` — a cross-site POST does not carry it, which is what makes the
  refresh endpoint unreachable from another origin.

`SameSite=Lax` also covers localhost development, where the ports differ but the
site does not. A cross-site deployment (frontend and API on different registrable
domains) would need `SameSite=None; Secure`, and that is a deliberate change to
this file, not a config flag.

## 3. CSRF — there is no CSRF token, and why that is the design

A CSRF token exists to protect a credential the browser attaches automatically to
cross-site requests. Here:

- every authenticated API call carries the access token in a header, which a
  cross-site request cannot set;
- the only endpoint that accepts the refresh cookie is `/api/auth/refresh`, which
  answers with a token in the response body — a cross-site attacker can send the
  request but cannot read the reply, and `SameSite=Lax` blocks the send anyway;
- `/api/auth/logout` accepts the cookie and does nothing an attacker wants.

So a CSRF token would guard an endpoint whose worst case is a silent re-issue. The
protection is `SameSite=Lax` + path scoping + header-borne access tokens, and those
three are asserted, not assumed:

- `server/__tests__/authRefreshCookie.test.js` pins the cookie attributes;
- `admin-crm/tests/storageSecurity.test.cjs` pins that browser auth material stays
  out of persistent storage (`utils/storage.ts` keeps a `Map` on web).

If any future endpoint accepts the refresh cookie **and** changes state, it needs a
CSRF token, and this section is the place to record why that changed.

## What is deliberately not in this model

- **No token in a URL.** Nothing accepts `?token=`, so tokens cannot leak through
  referrers, logs or shared links.
- **No long-lived access token.** 30 minutes bounds the damage of a leaked JWT, and
  refresh is a single round trip the client already performs.
- **No "remember me" that outlives the refresh TTL.** The 30-day refresh cookie is
  the longest-lived material in the system.
