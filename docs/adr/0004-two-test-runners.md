# 0004 — Two test runners, on purpose

**Status:** accepted
**Date:** 2026-12-10
**Task:** P-01

## Context

The client suite is 91 `node:test` files compiled from TypeScript. They are fast, they need no
transform of React Native source, and 39 of them test real logic. But 52 assert on file text,
and no test could mount a component: neither a renderer nor a testing library was a
dependency, so 605 passing tests said nothing about whether a screen renders.

## Decision

Keep `node:test` for logic — it is where the invoice arithmetic, date windows and formatting
live — and add `jest-expo` with `@testing-library/react-native` as a second runner
(`npm run test:ui`) for anything that has to mount. The two never overlap: a file belongs to
exactly one runner, decided by whether it renders.

## Consequences

Rendering gets the only toolchain that can transform React Native, without migrating 91 files
or slowing the fast suite. The cost is two commands and two CI jobs, and the discipline of
not writing a source-text assertion when a render test would do.
