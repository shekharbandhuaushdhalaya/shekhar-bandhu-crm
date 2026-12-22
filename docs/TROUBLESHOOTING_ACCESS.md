# A page will not open

The shell shows a page only when the signed-in user's role holds the permission the route
registry names in `admin-crm/constants/routes.ts`. This runbook is the owner's checklist when a
page that should open does not, or when an administrator cannot reach the pages that grant
access in the first place.

## What the app does now

- One read of `GET /api/rbac/my-permissions` serves every screen, per user and per firm. It used
  to be one request per component (79 of them), which is what pushed a shared office IP into the
  300-a-minute limit; a rate-limited answer then looked like "no rights".
- While the list is loading, guarded pages render. A read that has not finished is not a refusal.
- A read that fails shows the banner "We couldn't load your access." with a Retry button. The
  last list that was read stays in force.
- A route the user may not open renders a screen naming the page and the permission to ask for,
  instead of a blank page behind the shell.
- A role edit arrives over the `rbac_updated` socket event and re-reads the list.

## Checklist

1. **Network tab: `GET /api/rbac/my-permissions`.** Expect 200 with `role`, `permissions`,
   `workspaceProfile` and `workspacesEnabled`. For an administrator `permissions` must contain
   `*`; the server adds it to the admin role on every save, and the endpoint now returns the
   effective list rather than the stored one.
2. **Access control.** The admin role keeps `*` even when a save leaves it out, so an admin who
   removed it by mistake recovers on the next save rather than being locked out.
3. **Workspace panel.** The admin role must stay on the `office` profile. The server answers 409
   for any other choice, because access control, the audit log and pricing live there.
4. **The role in the active firm.** `firmRole` comes from the user's membership in the firm named
   by `x-firm-id` (or the token), not from the account's global role. A user can be an
   administrator in one firm and a manager in another.
5. **A 429 is a shared-IP budget.** Everyone in the office leaves through one public IP, so the
   per-minute limit is an office-wide budget. Raise `API_RATE_LIMIT_PER_MINUTE` (default 300)
   rather than asking people to retry.

## If a page still does not open

- Check the route's `permission` in `admin-crm/constants/routes.ts` against the permissions the
  server enforces on the same path. A registry entry that names a permission no role holds hides
  the page for everyone, including an admin whose wildcard was removed.
- Check the page has a route file under `admin-crm/app/`. The shell can only render a page that
  expo-router knows about.
