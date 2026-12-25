# Security policy

## Reporting a vulnerability

Report privately, through GitHub: **Security → Advisories → Report a vulnerability** on this
repository. That channel is preferred because it keeps the report, the fix and the
disclosure in one place and notifies the maintainer directly.

If the form is unavailable, contact the repository owner directly through the address on the
organisation profile. Please do not open a public issue, and do not test against the
production database.

Include what you did, what happened, what you expected, the smallest request or screen that
reproduces it, and whether any real customer data was visible. A proof of concept is
welcome; a destructive one is not.

## What to expect

| Stage | Target |
|---|---|
| Acknowledged | 3 working days |
| First assessment (severity, whether it is in scope) | 10 working days |
| Fix or mitigation for a critical or high finding | 30 days |
| Public disclosure | after the fix ships, by agreement |

## In scope

- Authentication, refresh and logout of all three token kinds (`docs/AUTH_TOKEN_MODEL.md`).
- Authorisation: every route that checks a permission (`docs/ACCESS_MATRIX.md`).
- Injection into MongoDB queries, including the search endpoints.
- Injection into the AI prompt path, and data returned by it.
- Personal data exposure across tenants, roles or branches.
- The customer portal and its invite flow.

## Out of scope

- Findings that need a compromised device or a stolen session token.
- Missing security headers on a route that only returns a static asset.
- Rate-limit budgets, unless a limit can be bypassed entirely.
- Denial of service through volume; the deployment is a single instance by design.

## Secrets

The repository holds no secrets. Configuration arrives as environment variables documented
in `.env.example`, and CI runs `gitleaks` on every push. If you find a credential in the
tree or in history, report it as a vulnerability rather than opening an issue: it has to be
rotated, not deleted.
