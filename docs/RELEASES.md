# Releases

A release is a git tag `vX.Y.Z` whose message is the newest heading in `CHANGELOG.md`, and the
code it marks is the `main` commit the changelog describes. There is no release branch and no
built artefact of its own: the server deploys from `main`, and the Expo web export is rebuilt per
deploy, so the tag's job is to name a point in history that the changelog explains.

## Cutting one

```
npm run release -- 1.2.0
git push origin v1.2.0
```

`scripts/release-tag.cjs` reads the top `## YYYY-MM-DD — title` entry and tags `HEAD` with it, so
the two cannot drift: the tag's message is the changelog's own words.

## Checking the discipline

```
npm run release:check
```

It fails when the newest tag's message is not the newest changelog heading, and when no `vX.Y.Z`
tag exists at all. It runs in the `quality` workflow on pushes to `main` (never on a pull request,
so an unreleased change does not block the change after it). A red `Release tag closes the
changelog` check on `main` means: the changelog moved and nobody released it.

The pre-existing tags (`pre-stack-merge`, `archive/*`) are not releases; the checker ignores
anything that is not `vX.Y.Z`.

## Version numbers

Semantic versioning, decided by the maintainer at release time:

- **major** — a migration that changes stored data, or an API contract the client cannot survive;
- **minor** — a new workflow or a new required setting;
- **patch** — fixes inside an existing workflow.

The number lives in the tag, not in `package.json`: the two packages are deployed together and a
version field that nobody bumps is a field that lies. `package.json` keeps `1.0.0` and the tag is
the record.

## What is not a release

A merged pull request, a deploy, and a tag are three different events. Merging does not deploy;
`render.yaml` does, on push to `main`. A deploy without a tag is normal between releases. A tag
without a deploy means somebody tagged a commit that `main` already had — also fine.
