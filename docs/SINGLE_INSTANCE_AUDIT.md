# Single-instance audit

The API runs one process against one database. Nothing in the code prevents a
second instance, and Render, PM2 and a rolling deploy will all happily provide
one. This document records what changes when that happens, so scaling is a
decision rather than an accident.

Declare the count with `INSTANCE_COUNT` (default 1). Above 1, the server logs each
of the entries below at startup, because a warning in a runbook is read once and a
warning in the log is read on every boot.

## Safe to scale as-is

| Component | Why it holds |
|---|---|
| Scheduled jobs (`task-overdue-check`, `expiry-alerts`, `daily-digest`, doctor greetings) | `utils/schedulerLock.js` takes a Mongo lease per tick with a conditional upsert; the loser collides on `_id` and skips. Verified in `taskOverdueChecker.js:179` and `server.js:521`. |
| Job queue worker | `services/jobQueue.js` claims with a lease (`deliveryLifecycle` `LEASE_MS`, `claimableFilter`, `claimUpdate`) before processing, so two pollers cannot take the same job. |
| Idempotency middleware | Backed by the `IdempotencyKey` collection, not memory. |
| Sessions and refresh tokens | `RefreshSession` in Mongo; a token issued by one instance verifies on another. |
| CSP reports | Stateless; each report is a log line. |

## Not safe, and what happens

| Component | Behaviour at N instances | Cost |
|---|---|---|
| `express-rate-limit` (global 100/min, auth 20/min, CSP 60/min) | Each instance keeps its own counter, so the effective ceiling is N times the configured value. | Brute-force and abuse budgets are looser than the config says. Fix: a shared store (`rate-limit-mongo` or Redis) before the instance count changes. |
| Socket.IO rooms | No Redis adapter is installed, so `io.to('firm:x').emit()` reaches only the sockets connected to the emitting instance. | A notification delivered through the wrong instance is silently lost: no error, no retry. Fix: `@socket.io/redis-adapter` plus a Redis instance, or pin the emitter to one instance. |
| Error tracker de-duplication | The 60 s / 20 event window is process memory. | A storm produces up to N reports per window instead of one. Alert thresholds should assume this. |
| `utils/agentTracker.js` `lastWriteTimes` | A plain object keyed by user id, never pruned. | Grows with the number of distinct users that have ever made a request in that process. Bounded by the user count, so it is a slow leak rather than a crash. |

## What is not a problem

The CSP report endpoint, health and readiness probes, static uploads and the
public verification routes hold no cross-request state.

## Before raising the instance count

1. Set `INSTANCE_COUNT` to the real number, so the startup log stops lying.
2. Move the rate-limit counters to a shared store, or accept the multiplied budget
   in writing.
3. Install a Socket.IO adapter, or document which notifications are allowed to be
   dropped.
4. Re-check the error-rate alert threshold against N.
