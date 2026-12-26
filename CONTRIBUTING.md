# Contributing

This repository is worked on by people and by agents, with the same rules for both.
`AGENTS.md` holds the short version an agent loads first; this file is the human one and
says why each rule exists.

## Before you start

Requirements: Node 24 (`.nvmrc`), npm 11, and — for the web build — Python 3 for the font
step. Run `npm install` inside `server/` and `admin-crm/` separately; there is no workspace
root install.

| Goal | Command |
|---|---|
| Everything CI runs, both sides | `npm run verify` at the repository root |
| The client alone | `npm --prefix admin-crm run typecheck && npm --prefix admin-crm test` |
| The server alone | `npm --prefix server test` |
| Documents, links and citations | `npm run docs:check` |

## One task, one scope, one branch

Every change is registered in `docs/task-scopes.json` before it starts, with an allow-list
of the paths it may touch. `node scripts/check-task-scope.js <ID>` fails when the diff
touches a file outside that list. This is not bureaucracy: it is what stops a "small fix"
from quietly rewriting the dashboard.

1. Work in its own worktree: `git worktree add -B ws/<id>-<slug> ../wt/<id> origin/main`.
2. Register the task and its allow-list in `docs/task-scopes.json`.
3. Implement, with the tests that prove the behaviour rather than that the source contains
   a string.
4. Update `docs/PROGRAMME_LOG.md` (what changed and how it was verified) and, if a document
   states a number, the document.
5. Run the gates below. Then commit.

## Gates

| Gate | Command | Fails when |
|---|---|---|
| Client types | `npm --prefix admin-crm run typecheck` | any type error |
| Client lint | `npm --prefix admin-crm run lint` | any warning |
| Client tests | `npm --prefix admin-crm test` | any failing `node:test` file |
| Server lint | `npm --prefix server run lint` | any warning |
| Server tests | `npm --prefix server test` | any failing suite |
| UI conformance | `node admin-crm/scripts/ui-conformance.cjs` | any rule above 0 |
| API contract | `node admin-crm/scripts/api-contract.cjs` | a client call with no route, or a route drift |
| Documents | `node scripts/check-doc-links.js` and `node scripts/check-coverage-claims.js` | a broken link, a path a document claims that is not there |
| Task scope | `node scripts/check-task-scope.js <ID>` | a file outside the allow-list |

Do not weaken a gate to land a change. `admin-crm/scripts/ui-conformance.cjs`,
`docs/UI_STANDARDS.md` and the baseline files are on the forbidden list on purpose: if the
rule is wrong, the fix is a separate task that argues for it.

## Commit messages

One line, imperative, under 72 characters, saying what the tree does afterwards — not the
file names and not the history. Body only when the reason is not obvious. Reference the
task id.

```
One banded report table, one zebra, no local cell chrome

W70. The three report tables built their own header and cell styles under names the
conformance rule could not see; they now use TableHeader and DetailRow, and the
rule closes the hole in tests/uiConformance.test.cjs.
```

## Pull requests

Open the pull request **ready for review**, not as a draft, against `main`. The body states
what changed, why, what was verified, and what is deliberately not done. One pull request
per task; push fixes to the same branch rather than opening another.

Branch protection is a repository setting rather than a file. The repository must have:

| Setting | Where |
| --- | --- |
| require a pull request before merging, with at least one approval | Branches → `main` → protection |
| require the `quality` checks to pass | same, "Require status checks" |
| do not allow administrators to bypass | same, "Do not allow bypassing" |
| delete the head branch on merge | Settings → General → "Automatically delete head branches" |
| no force pushes, no deletions | Branches → `main` → protection |

`npm run branch-protection` reads those settings back from the GitHub API and prints a
`PASS`/`FAIL` per rule; without `GITHUB_TOKEN` it exits 2 rather than pretending. The
delete-on-merge branch is also deleted by `.github/workflows/branch-hygiene.yml`, so a merge
clicked without the checkbox still leaves no head branch behind.

If a merge has to happen without those, say so in the pull request — the exception is the
information, not the silence.

## Releases

A release is a tag, and the tag's message is the newest heading in `CHANGELOG.md`. See
[`docs/RELEASES.md`](docs/RELEASES.md); the short version:

```
npm run release -- 1.2.0     # tag the current head v1.2.0 with the changelog's newest entry
git push origin v1.2.0
```

`npm run release:check` fails while the changelog has an entry that no tag closes. It runs
in CI on `main` only — a release that has not been cut must not block the work feeding it.

## Code conventions that are not negotiable

- **Colour and type come from tokens.** `constants/theme.ts` is the only place a colour,
  weight or size literal may appear.
- **One table vocabulary.** `DataTable` for paged ledgers, `DetailTable` for embedded
  grids, and the row rhythm comes from `DetailRow`/`TableHeader` props. No local `th`/`td`.
- **A state is a pill, an icon or a border.** Not a coloured row.
- **Money** goes through `Money` and `NumericText`, so digits align everywhere.
- **Permissions** are typed: `can()`/`hasAny()` take the `Permission` union. A new key is
  added to the server catalogue first.
- **Server errors** go through `sendInternalError`, so the log carries a `requestId`.
- **Lists** that can grow are `FlatList`, not `ScrollView`.

## Reporting a security problem

Do not open an issue. See `SECURITY.md`.
