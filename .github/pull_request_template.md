<!--
This template exists because one branch arrived as 309 files and 11k lines, and the
review that mattered never happened. Keep the PR small enough to read, and answer the
three questions a reviewer cannot answer from the diff: what breaks if this is wrong,
how is it switched off, and what did you not verify.
-->

## What this changes

<!-- One paragraph. What was true before, what is true after. -->

## Why now

<!-- The ticket, the measurement, the incident, or the review comment. -->

## Risk

- [ ] Changes a database schema or runs a migration
- [ ] Changes money, stock, GST or a printed document
- [ ] Changes authentication, authorisation or tenant scoping
- [ ] Adds a flag or environment variable (documented in `server/.env.example`)
- [ ] None of the above

## Switched off / rolled back by

<!--
Every risky change needs an answer. "Deploy the previous tag" is an answer; "revert the
commit" is not, for anything that wrote data.
-->

## Gates run locally

- [ ] Scope check output (node scripts/check-task-scope.js T<N>)
- [ ] `cd server && npm test`
- [ ] `cd server && npm run lint`
- [ ] `cd admin-crm && npm run typecheck && npm test`
- [ ] `node scripts/update-readme-counts.js` (if tests were added or removed)
- [ ] `node scripts/check-doc-links.js` (if docs were touched)
- [ ] `cd server && npm run openapi` (if routes were added or changed)

## UNVERIFIED

<!--
What this PR claims that nothing in CI proves: a provider setting, a live deployment, a
restore drill, an alert that fires. Write "nothing" only if that is true. A reviewer
reads this section first.
-->
