# Enforcing the Content-Security-Policy

The product serves a report-only CSP today. Nothing is blocked; the header's only job is
to make browsers send reports about what *would* have been blocked. This is the procedure
for turning it into an enforced policy, and the reasons it has not been done yet.

Owner decision, not an engineering one: enforcement is the moment a mistake in the policy
becomes a blank screen for the accountant. Read the "Not yet" section before scheduling it.

## Where the policy lives

The same directive set is written in three places, and a test compares all three:

| File | Serves | How it changes |
|---|---|---|
| `server/src/cspPolicy.js` | API responses (helmet) | code change, redeploy the API |
| `admin-crm/vercel.json` | the web build on Vercel | JSON change, redeploy the web build |
| `admin-crm/nginx.conf` | the self-hosted image (two `server` blocks) | file change, rebuild the image |

`server/__tests__/cspHeaderParity.test.js` fails if the three disagree. Change all three in
one pull request, or the test tells you which one you missed.

The current header, identical in all three:

```
default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none';
form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob: https:; font-src 'self' data:;
connect-src 'self' https: wss:; upgrade-insecure-requests;
report-uri https://shekhar-bandhu-crm-api.onrender.com/api/csp-report;
report-to csp-endpoint
```

## Step 1 — read the reports

Reports are logged, not stored. The API writes one line per report:

```
[warn] [csp] {"directive":"style-src","blocked":"inline","document":"https://app.example.com/",...}
```

Collect a week of them from the log sink, then:

```
node server/scripts/summarise-csp-reports.js csp-week.log
```

The script separates violations caused by our own pages from those caused by browser
extensions (a `chrome-extension://` blocked URI is a staff member's extension, not a bug in
the product). It exits 0 either way: the decision is a person's, not a script's.

Enforce a directive only when its own-page count has been zero for a week **and** the
pages people actually use were visited during that week. A quiet log from a week nobody
worked is not evidence.

## Step 2 — the one directive that cannot be enforced

`style-src 'unsafe-inline'` stays. It is not there because of our markup — `app/` has no
inline `style={{}}` props — it is there because every screen is built with
react-native-web, which compiles `StyleSheet.create` rules into a stylesheet it injects at
runtime. An injected `<style>` element is an inline style as far as CSP is concerned.

Removing `'unsafe-inline'` would blank the UI, and the fix is a re-platform of the front
end, not a header change. Record it as an accepted risk with these compensating controls:
`script-src 'self'` (no inline or remote script at all), `object-src 'none'`,
`frame-ancestors 'none'`, and `default-src 'self'`. Revisit only if the UI stops being
React Native Web.

## Step 3 — enforce

1. Confirm step 1 for every directive except `style-src`.
2. In all three files, rename the header from `Content-Security-Policy-Report-Only` to
   `Content-Security-Policy`. Keep `report-uri`/`report-to` in place: reports keep arriving
   and are the fastest way to see what enforcement broke.
3. Run the gates: `cd server && npx jest __tests__/cspHeaderParity.test.js`,
   `cd admin-crm && node scripts/ui-conformance.cjs`.
4. Deploy the API, then the web build, then the image. Deploy the API first: the report
   endpoint must exist before browsers start posting to it under enforcement.
5. Verify with the browser, not with curl on the API host:
   `curl -sI https://<web-host>/ | grep -i content-security-policy` must show
   `Content-Security-Policy:` with no `-Report-Only`.
6. Walk the eight screens that carry the money and the printing — POS, sales list, stock,
   collections, MR dashboard, doctor panel, purchase, settings — with the browser console
   open, and note every blocked resource. Then watch the report log for an hour. Record
   what was blocked on the pilot's observation sheet, so the entry that survives the fix
   says which screen it broke.

## Rollback

Rename the header back to `-Report-Only` in the three files and redeploy. That is the whole
rollback: the policy text is unchanged, so nothing else has to be re-derived. Expect
15 minutes: a Vercel deploy plus an image rebuild.

## What enforcement does not fix

The policy has no nonce and no hash, so `script-src 'self'` is the only script control. A
compromised dependency still executes. Enforcement narrows the blast radius of an injected
`<script>`; it does not substitute for reviewing dependencies or for the server-side
authorisation checks, which are the actual boundary.
