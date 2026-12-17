# Expo 58 / React Native 0.89 upgrade assessment

Written against `admin-crm` at Expo SDK 54, React Native 0.81.5, React 19.1.0,
`expo-router` 6.0.24. Nothing here is applied; this is what the move costs.

## Why the audit asks for it

`npm audit --omit=dev` reports 22 findings (17 moderate, 5 low, 0 high, 0
critical) and every one of them is in build or test tooling: `@expo/cli`,
`@react-native/babel-plugin-codegen`, `@react-native/babel-preset`,
`@react-native/codegen`, `@react-native/community-cli-plugin`,
`@react-native/dev-middleware`, `@jest/transform`, `@expo/fingerprint`. None of
them is in the browser bundle, and `--omit=dev` does not remove them because
Expo ships the CLI and codegen as runtime dependencies.

So this is a supply-chain hygiene upgrade, not a live vulnerability. It has no
user-facing benefit, and it is the single most disruptive change available to
this codebase. Treat it as scheduled work, not as a fix.

## What moves

| Package | Now | Target | Note |
|---|---|---|---|
| `expo` | 54.0.x | 58.1.3 | Two SDK majors. Each carries its own breaking changes. |
| `react-native` | 0.81.5 | 0.89.0 | New Architecture only; the legacy bridge is gone. |
| `react` | 19.1.0 | 19.2.x | Minor; `use()` and `<Activity>` become stable. |
| `babel-preset-expo` | (transitive) | 58.0.30 | The only direct dependency flagged. |
| `expo-router` | 6.0.24 | 7.x | Route group and typed-route behaviour changes. |
| `react-native-web` | 0.21.x | 0.22.x | The web build is this app's primary target; check it first. |

## What will break, in the order it will break

1. **Web export.** This app is a web app first (`react-native-web`, static
   export, a bundle budget in CI). RNW 0.22 changes how styles are serialised
   and how `Pressable` reports focus. Expect visual diffs on hover, focus rings
   and any `StyleSheet` flattening.
2. **New Architecture only.** Any dependency still on the old bridge stops
   working. Audit the list: `expo-print`, `expo-file-system`,
   `expo-secure-store`, `expo-notifications`, `react-native-svg`,
   `@react-native-community/*`. Each needs a New Architecture-compatible
   version.
3. **`expo-router` 7.** Typed routes and route-group resolution change. The
   `screens/integrated/RouteScreen_*.tsx` lazy boundaries and the deep links the
   frontend tests assert are the risky surface.
4. **Fonts.** `expo-font` 14 changes `isLoaded` semantics; `AppText.fontForStyle`
   depends on it and clamps weights itself.
5. **`process.env.EXPO_PUBLIC_*` inlining.** Verify `utils/apiBaseUrl` still sees
   the value at build time; a silent empty base URL fails the frontend test that
   guards it.

## What must be tested before merging

- `npm run typecheck` — 930 `any` means the compiler will not catch much, so
  this is a floor, not a proof.
- `npm test` (284 tests) — the route, workspace and factory assertions are the
  cheapest regression net available.
- `npm run build:web` plus `performance-bundle-metrics.cjs --check` — the bundle
  budget must still hold; an SDK bump that adds 100 KB gzipped is a real cost.
- Manual: login, dashboard, one invoice create and finalize, one print, dark
  mode, and the portal on a phone-width viewport.
- The native builds (`eas build`), if iOS and Android are still shipping.

## Recommendation

Do it in one branch, one SDK major at a time (54 → 56 → 58), with the web
export checked at each step. Do not run `npm audit fix --force`: it will pin
`expo` to a version that does not exist and break the toolchain.

Budget two to three days, most of it on the RNW style diffs and the
`expo-router` typed routes. Schedule it after the file splits in the checklist,
because debugging a 900-line screen through a framework upgrade is twice the
work.
