# The twelve open dependency PRs

Twelve Dependabot PRs are open. They are not twelve of the same thing: five are CI
actions, four are runtime packages we ship, and three are pieces of an Expo SDK
upgrade that Dependabot classified as routine. This is the triage, with the state of
CI on each.

| PR | Package | Kind | CI | Verdict |
|---:|---|---|---|---|
| 168 | server-minor group (express-rate-limit, mongoose, globals) | runtime | green | **merge today** |
| 169 | helmet 8.3.0 → 9.0.0 | runtime | green | **merge today**, after re-reading the CSP |
| 172 | expo-secure-store 15.0.8 → 58.0.4 | runtime | green | green but **wrong**; close |
| 173 | babel-preset-expo 54 → 59 | build | green | needs the SDK plan |
| 170 | client-minor group (react, react-native, reanimated, screens…) | runtime | red | needs the SDK plan |
| 174 | eslint-plugin-react-hooks 5.2 → 7.1 | dev | red | needs a decision, not a merge |
| 171 | eslint 9.39 → 10.17 | dev | red | blocked on the plugin ecosystem |
| 167 | actions/setup-python 6 → 7 | CI | red | red for an unrelated flake |
| 163 | actions/checkout 5 → 7 | CI | green | safe, no code touches it |
| 165 | actions/setup-node 5 → 7 | CI | green | safe, but see the npm pin |
| 166 | actions/github-script 7 → 9 | CI | green | safe |
| 164 | gitleaks/gitleaks-action 2 → 3 | CI | green | safe |

## Merge today: 168 and 169

**168, the server minor group.** `express-rate-limit` 8.7.5 → 8.7.6,
`mongoose` 9.x → 9.x and `globals`. Patch and minor on a pinned major, green CI.
Nothing in the code reads a changed API.

**169, helmet 8 → 9.** This one is a major on a package we ship, so it deserves the
detail: read against `server/src/app.js`, every breaking change in 9.0.0 is one we
already satisfy.

| helmet 9 breaking change | Our code |
|---|---|
| CSP directive values must be a string, array or `Set` | `src/cspPolicy.js` uses arrays, and one string for `reportTo`. Compatible. |
| HSTS `max-age` under ~100 years | We do not set HSTS; the default is one year. |
| Referrer-Policy: the empty string is no longer valid | We do not set Referrer-Policy. |
| Node 22 or newer required | CI and the Dockerfile run Node 24. |

And the reason this is safe rather than merely plausible: `node
scripts/csp-summary.cjs` prints the policy the API serves, and
`__tests__/cspHeaderParity.test.js` asserts it is byte-identical to the Vercel and
nginx copies. If helmet 9 changed a single directive, one of those two says so
before the deploy does.

## Green but wrong: 172, expo-secure-store 15 → 58

Expo moved to unified versioning: `expo-secure-store@58` is the release that ships
with Expo SDK 58. This app is on SDK 54 (`babel-preset-expo@54`, `expo@54`). Merging
it installs a module built for a newer native runtime into an older app.

CI is green because the frontend job builds for web, and `expo-secure-store` is
required lazily behind `Platform.OS !== 'web'` in `utils/storage.ts` — the code path
never runs. A green build here proves nothing about the device.

Close it. It arrives, correctly, with the SDK upgrade.

## Needs a plan: 170 and 173

Both are the same work: Expo SDK 54 → 59, which carries React Native 0.81 → 0.89,
React 19.1 → 19.3, reanimated 4.1 → 4.8 and the screens/safe-area packages. That is
one branch, one changelog read, one device test pass, not four PRs.

`170` is the honest signal that this is not a minor bump: it fails typecheck with
two classes of error that only appear across a React Native major.

- `app/login.tsx(254,69): Property 'focus' does not exist on type 'TextInputType'`
  — the ref type for `TextInput` changed.
- `Type 'Element | null' is not assignable to type 'Element | ComponentType<any>'`
  in `app/purchase-requisitions/index.tsx`, `app/queries/index.tsx` and
  `app/sales-returns/index.tsx` — a nullable slot in the navigation/render API that
  used to be tolerated.

Both are mechanical to fix once, and pointless to fix four times.

## Needs a decision: 174 and 171

`174`, `eslint-plugin-react-hooks` 5 → 7, turns on the React Compiler lint rules.
The build then fails on rules like *"Calling setState synchronously within an effect
can trigger cascading renders"* and *"Cannot call impure function during render"*,
at more than thirty call sites. Those are real findings — an effect that
synchronously sets state is an extra render on every mount — but they are a
refactor, not a dependency bump. Two honest options: adopt the rules and fix the
sites, or pin the plugin to 5 and keep the debt visible.

`171`, `eslint` 9 → 10, cannot install: `eslint-plugin-react@7.37.5` does not accept
eslint 10 yet, and npm refuses the tree. It is blocked upstream, not by us. Leave it
open and re-check when the plugins release.

## Red for an unrelated reason: 167

`actions/setup-python` 6 → 7 fails `Backend lint and tests` on four tests, in the
daily digest scheduler suite and the manufacturing batch search tenant isolation
suite. Neither touches Python. Both suites pass locally on this branch, so the
failure is timing-dependent in CI, and the action bump is not the cause. It is worth
fixing those two suites for their own sake — a flaky suite is what makes a real
regression look like noise — but that is a separate issue from this PR.

## CI-only and safe: 163, 164, 165, 166

Four action bumps, all green. One caveat on `165`: `actions/setup-node` supplies the
npm that runs `npm ci`, which is why `scripts/check-package-manager.cjs` exists. When
the action's bundled npm crosses a major, that check prints the drift rather than
failing, so the bump stays a one-line review.

## What should change in `.github/dependabot.yml`

Two rules in that file are written for a world where 0.x and 1.x versions behave the
same way, and both PRs that should never have existed came through the gap.

1. `react-native` ignores `semver-major` only. React Native is on 0.x, where a
   *minor* is a breaking release, and 0.81.5 → 0.89.0 is classified as minor — so
   the ignore rule never fires and the update lands inside the `client-minor` group.
   The ignore should cover `semver-minor` too.
2. `expo-secure-store` and `babel-preset-expo` are not listed at all. The ignore
   list names `expo` only, which does not match its sibling packages. A
   `dependency-name: "expo-*"` rule covers them, and `babel-preset-expo` needs its
   own entry.

Both changes are applied in this branch.
