# 0002 — One row rhythm: table chrome lives in `DetailTable`

**Status:** accepted
**Date:** 2026-12-10
**Task:** W70

## Context

Three report tables had each built their own header and cell styles (`rmTh`, `rmTd`,
`tableHeader`, `th`, `tableRow`) and two of them striped rows with `colors.bg.secondary` —
which is `#FFFFFF` in the light palette, so the stripes were invisible. The conformance
script could not see any of it: it recognised four shared style names.

## Decision

Columns and rows are declared with `<DetailRow>` and `<TableHeader>`, and the rhythm is
carried by three props: `banded` (rounded, padded, no rule), `striped` (the one zebra tint,
`bg.primary`, decided in `DetailTable.tsx`) and `DataTable` for paged ledgers. No screen
declares a `th`/`td` style.

## Consequences

A year of visual inconsistency stops being possible: a `*Th`/`*Td` style fails the client
suite unless its opening tag is one of the shared primitives. The cost is that a table with a
genuinely different shape has to extend the primitive rather than write a local style, which
is the argument we want to have.
