# Architecture decision records

A decision that was argued once, written down so it is not argued again from memory. One
file per decision, numbered, never edited after acceptance — a reversal is a new record that
supersedes the old one, because the reasoning at the time is part of the record.

Write one when a choice is expensive to reverse or keeps coming back: a data model, an
authentication shape, a shared component vocabulary, a deployment assumption. Do not write
one for a rename.

## Template

```markdown
# NNNN — Title in the imperative

**Status:** accepted | superseded by NNNN
**Date:** YYYY-MM-DD
**Task:** the id in docs/task-scopes.json, if the decision came from one

## Context

What forced a choice. The constraints, the numbers, the failure that made it visible.

## Decision

What we do now, stated so it can be checked.

## Consequences

What this makes easy, what it makes hard, and what would have to change to revisit it.
```

## Records

| Record | Decision |
|---|---|
| [0001](0001-record-decisions.md) | Decisions are recorded here, not in chat |
| [0002](0002-one-row-rhythm.md) | One row rhythm: table chrome lives in `DetailTable`, never in a screen |
| [0003](0003-typed-permissions.md) | Permission keys are typed end to end from the server catalogue |
| [0004](0004-two-test-runners.md) | Two test runners: `node:test` for logic, `jest-expo` for rendering |
| [0005](0005-single-process-deployment.md) | One process until Redis exists, stated and enforced rather than assumed |
