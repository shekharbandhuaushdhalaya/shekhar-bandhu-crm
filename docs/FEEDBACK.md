# Feedback: a report path that reaches the people who fix it

A user who hits a broken screen has two bad options today: phone someone, or say nothing. This is
the third one.

## 1. What the user sees

`/feedback`, reachable from **Settings → Send feedback** (the button in the Settings header) and
from the sidebar's Settings group.

Four fields, three of them chips:

| Field | Values | Why |
|---|---|---|
| Kind | Something is wrong / It could be better / I have a question | decides who reads it first |
| Cost | Annoying / Slowing me down / Blocking my work | the only severity a user can judge |
| Screen | prefilled from the current route, editable | so the report names the page |
| What happened | free text, 10 to 4000 characters | the actual report |

The screen pre-fills the route the user was on, so the common case — "this screen is wrong" — is
two taps and a sentence. The send button stays disabled until the message is long enough to act
on, and says how many characters are needed.

## 2. What is stored

`server/models/Feedback.js`:

| Field | Type | Notes |
|---|---|---|
| `userId` | ObjectId → User | who wrote it; required |
| `userName`, `role` | String | copied at write time, so a later rename does not rewrite history |
| `screen` | String, ≤ 200 | the route |
| `category` | `bug` \| `idea` \| `question` | required |
| `severity` | `low` \| `medium` \| `high` | default `medium` |
| `message` | String, 10–4000 | required |
| `status` | `open` \| `triaged` \| `resolved` \| `closed` | default `open` |
| `reply` | String, ≤ 4000 | one reply, written by the admin who handled it |
| `handledBy`, `handledAt` | String, Date | who closed it and when |
| `firmId` | ObjectId → Firm | added by `tenantPlugin`; a report never crosses firms |

The model carries the tenant plugin, so a report belongs to the firm the user was working in.

## 3. The API

Mounted at `/api/feedback` behind `authenticateJWT` in `server/src/app.js`.

| Method | Path | Who | What |
|---|---|---|---|
| `POST` | `/api/feedback` | any signed-in user | create a report; 400 for a short message, an unknown category or a missing screen |
| `GET` | `/api/feedback` | any signed-in user | own reports, newest first, at most 200 |
| `GET` | `/api/feedback?scope=all` | admin only | every report; 403 for anyone else |
| `PATCH` | `/api/feedback/:id` | admin only | set `status` and/or `reply`; records `handledBy`, `handledAt` and an audit entry |

Validation lives in the route, not the model, so a bad request is a 400 with a sentence the user
can act on rather than a Mongoose cast error. `PATCH` writes an `FEEDBACK_UPDATED` entry through
`utils/auditLogger`, so closing a report is visible in the audit trail like any other decision.

## 4. Tests

`server/__tests__/feedback.test.js` — 11 tests:

- a message under 10 characters is refused **before** anything is written;
- an unknown category, and a missing screen, are refused;
- a stored report carries the reporter's id, name, role and the trimmed message;
- a staff member reads only their own reports, and is refused `scope=all`;
- an admin reads everything;
- a staff member cannot `PATCH`;
- an admin closes a report: status, reply, `handledBy`, `handledAt`, one save, one audit entry;
- an unknown status is refused; a missing id is a 404, not a crash.

## 5. What this does not do yet

- **No admin inbox screen.** The `GET ?scope=all` and `PATCH` endpoints exist and are tested, but
  there is no screen that lists every report. Until there is, an admin reads them through the API.
- **No attachment.** A screenshot is the most useful thing a bug report can carry, and adding
  upload is its own task (storage, size limits, virus scan). Not pretended here.
- **No notification.** Nothing tells the team a report arrived; the audit entry and the collection
  are the record.
