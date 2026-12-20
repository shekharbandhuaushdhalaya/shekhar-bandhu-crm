# Splitting a delivery that is too large to review

`scripts/check-pr-size.js` counts the lines a pull request adds and removes and warns past
1500. The number is not a style rule: it is roughly what a reviewer can hold in their head
and check properly in one sitting. A pull request over it gets read once and approved, which
is worse than not being read at all, because it looks reviewed.

So a delivery that arrives as one branch of 309 files and 11,000 lines is split before it is
opened. This file records how, and the rules that make each piece safe to merge on its own.

## Split by review unit, not by file count

A pull request is one question: "is this change correct?" A file count split produces
pull requests nobody can answer that for - half a route here, its test there.

Each pull request below answers one question, runs green alone, and leaves the repository in
a state where every earlier pull request still works.

| Pull request | The question it answers | Lines |
|---|---|---|
| N0 | Does the repository's own bookkeeping match the tree? | ~1250 |
| N1a | Is every outbound message behind one consent gate? | ~1100 |
| N1b | Can the gate run in warn mode, and what would it have blocked? | ~820 |
| N1c | Is SMS held to the DLT register the law asks for? | ~470 |
| N1d | Can the paper consent the firm already has be imported, without inventing any? | ~480 |
| N1e | Does a licence expiry become a task with an owner, before the deadline? | ~440 |
| N1f | Can a withdrawal be made in one tap? | ~580 |

## The rules each piece follows

- **Green alone.** `npm test` in `admin-crm` and the server suite both pass at every commit,
  not only at the top of the stack.
- **The catalogues stay in sync.** `server/utils/permissions.js`, the generated
  `admin-crm/utils/permissionKeys.ts`, `permissionUsage.test.cjs` and
  `permissionEnforcement.test.js` change together in the pull request that adds the
  permission. A permission that no server route reads, or that no client screen uses, is
  listed with a reason rather than left unexplained.
- **A route and its screen ship together.** `constants/routes.ts` gets the path, the
  navigation group and the permission in the same pull request as the screen, so the route
  test never sees a path with no screen or a screen with no path.
- **Documentation moves with the feature.** A document may not cite a path that does not
  exist yet; if a later pull request adds the file, the citation waits for it.
- **Each piece is switched off or inert until used.** A new rule is registered disabled, an
  import is a dry run unless told otherwise, and a new mode defaults to the behaviour that
  changes nothing.

## When a piece cannot be split further

Sometimes one file cannot be cut in half honestly - a service and its tests, or a route and
the model it reads. Then the pull request says so in its body, with the number and the
reason, and the reviewer decides. The warning in CI is a warning for that reason: it asks
for a sentence, not a smaller diff.
