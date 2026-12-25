# 0005 — One process until Redis exists

**Status:** accepted
**Date:** 2026-12-10
**Task:** P-06

## Context

Rate limiting uses `express-rate-limit`'s in-process store and Socket.IO has no adapter.
`render.yaml` pins `numInstances: 1` and comments that a second instance multiplies every
budget. That is a correct deployment today and a silent security regression the first time
someone scales out.

## Decision

The single process is a stated constraint, not an accident. `REDIS_URL` selects a Redis store
for the limiter and a Redis adapter for Socket.IO. With no `REDIS_URL` and a configuration that
asks for more than one process, the server refuses to start and names the variable.

## Consequences

Scaling out becomes a two-variable change rather than a rediscovery of the bug. The cost is a
boot-time failure mode that has to be understood by whoever sets `WEB_CONCURRENCY`; the error
message says exactly what to do.
