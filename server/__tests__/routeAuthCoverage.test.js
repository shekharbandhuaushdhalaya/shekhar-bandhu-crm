const { scan } = require('../scripts/route-auth-allowlist');
const allowlist = require('./routeAuthAllowlist.json');

// Every registration either carries a permission/identity guard in its
// middleware chain or is listed in routeAuthAllowlist.json with the reason it
// does not need one. The audit that produced that file started from "605
// registrations against 547 authorize( calls"; the gap was mount-level
// authenticateJWT plus a handful of public surfaces, none of them unguarded by
// accident. This test keeps it that way: a new route cannot appear without a
// guard, and an entry that gains a guard has to be deleted.
test('every route is guarded or has a recorded reason not to be', () => {
  const found = scan();
  const problems = [];

  for (const key of Object.keys(found)) {
    if (!allowlist[key]) problems.push(`${key} has no guard and no allowlist entry`);
  }
  for (const key of Object.keys(allowlist)) {
    if (!found[key]) problems.push(`${key} is allowlisted but is now guarded (or gone) — delete the entry`);
  }

  expect(problems).toEqual([]);
});

test('an allowlist entry states why, not just that', () => {
  const thin = Object.entries(allowlist)
    .filter(([, reason]) => typeof reason !== 'string' || reason.trim().length < 20)
    .map(([key]) => key);
  expect(thin).toEqual([]);
});
