# Working notes for agents

Two apps: `admin-crm/` (Expo / React Native, shipped as web) and `server/` (Express + Mongoose 9).

## Commands
- Frontend typecheck: `cd admin-crm && npx tsc --noEmit`
- Frontend tests: `cd admin-crm && node scripts/test-frontend.cjs` (compiles the files it needs into `.test-dist/`; do not `require` those files directly without a build)
- Frontend web bundle: `cd admin-crm && npx expo export --platform web`
- UI conformance: `cd admin-crm && node scripts/ui-conformance.cjs` (`--update` rewrites `tests/ui-conformance-baseline.json`; the counts are a ratchet and may only go down)
- Server tests: `cd server && npx jest <path>` for a single suite, `npx jest --forceExit` for all

## Gotchas
- About nine server suites (`mr*`, `*integration`, `challanConcurrency`) start `mongodb-memory-server`, which fails in this sandbox with `MongoServerSelectionError: Missing required sub-document 'driver'`. Those failures are environmental, not code.
- Mongoose 9: `schema._indexes` is an array of `[fields, options]`, so `schema.removeIndex('name_1')` silently does nothing. Pass the field spec (`schema.removeIndex({ a: 1 })`). Inline `unique: true` is synthesised from the path and is only retired by clearing `schema.path(name)._index`.
- `utils/tenantPlugin.js` rewrites unique indexes to `firmId + fields`; `__tests__/tenantIndexScope.test.js` fails if a global unique business index reappears.
- All money/date formatting goes through `admin-crm/utils/format.ts`; a `toLocale*` call in a screen fails the conformance test.
- UI conventions (page anatomy, dialogs, toasts, tokens) are in `docs/UI_STANDARDS.md`. Read it before touching a screen's chrome.
