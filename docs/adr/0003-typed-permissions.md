# 0003 — Permission keys are typed end to end

**Status:** accepted
**Date:** 2026-12-10

## Context

`can('invoice:veiw')` failed silently: the server answered 403 and the screen showed an empty
panel. The client had 84 string keys, the server had 84, and nothing compared them.

## Decision

`server/utils/permissions.js` is the catalogue. `admin-crm/utils/permissionKeys.ts` is
generated from it and exports the `Permission` union; `can()` and `hasAny()` accept only that
union. Two tests fail on drift: one when a screen uses a key the catalogue does not define,
one when the catalogue defines a key no screen uses. `server/__tests__/authorizePermissions.test.js`
fails on an `authorize()` literal outside the catalogue.

## Consequences

A typo fails on the commit that adds it, in the editor and in CI. The cost is that a new
permission needs two files touched in one change, which is the point: one of them is the
authorisation decision.
