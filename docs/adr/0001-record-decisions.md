# 0001 — Decisions are recorded here

**Status:** accepted
**Date:** 2026-12-10

## Context

The repository has 58 documents describing what the product does, and none describing why a
choice was made over the alternative. The same arguments were being re-opened in chat and in
review: which table primitive, which runner, whether a second instance is safe.

## Decision

Every decision that is expensive to reverse gets a numbered record in `docs/adr/`. The record
names the constraint, the decision and what it costs. Records are immutable; a reversal is a
new record that supersedes the old one.

## Consequences

A new contributor can read five short files instead of reconstructing intent from diffs.
The cost is that a decision must be stated precisely enough to be checked, which is where the
value is: "we use one zebra" is checkable, "keep tables consistent" is not.
