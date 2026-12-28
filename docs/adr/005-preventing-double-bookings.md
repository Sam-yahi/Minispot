# ADR-005: Preventing double bookings with an exclusion constraint and an advisory lock

**Status:** Accepted · December 17, 2026

## Context

NFR-01 says a slot must never hold more bookings than its service's capacity, even under concurrent requests from several API instances. The naive approach, "check if the slot is free, then insert", has a race condition: two requests can both see the slot as free and both insert.

Services have a capacity: 1 for an exclusive tour, more for a group visit. Cancelled bookings must free the slot.

## Options considered

1. **Check in application code only.** Simple, but broken under concurrency, the exact bug we must avoid.
2. **Unique index on `(serviceId, startsAt)`.** Catches identical start times only. A 30-minute booking at 10:15 still overlaps one at 10:00. It also can't ignore cancelled rows without a partial index, and doesn't handle capacity > 1.
3. **`SERIALIZABLE` isolation.** Postgres detects the conflict, but every booking transaction must then be retried on error `40001`, and unrelated bookings can conflict too.
4. **Exclusion constraint + advisory lock** (chosen).

## Decision

- **Capacity 1:** the booking stores `exclusive = true`, and a GiST exclusion constraint refuses two active (`PENDING` or `CONFIRMED`) exclusive bookings of the same service whose `[startsAt, endsAt)` ranges overlap. The database is the final judge; the API maps error `23P01` to HTTP 409 "This time was just taken".
- **Capacity > 1:** the booking transaction takes `pg_advisory_xact_lock` on a hash of `(serviceId, startsAt)`, counts active overlapping bookings, and inserts only if the count is below capacity. Only requests for the same slot wait; the lock is released automatically at commit or rollback.
- **Duplicates from double clicks or retries:** a unique `(organizationId, idempotencyKey)` returns the existing booking.

Reschedules (staff or parent) go through the same transaction for the new slot.

## Consequences

**Good**

- Correct even if the application code has a bug: for capacity 1, Postgres refuses the overlap no matter who inserts.
- Proven by tests against real Postgres: 20 parallel requests on a capacity-1 slot give exactly 1 booking; on a capacity-3 slot, exactly 3.
- No retry loop, and bookings on different slots never block each other.

**Bad, accepted**

- Needs the `btree_gist` extension and a hand-written migration, because Prisma can't express exclusion constraints.
- Capacity > 1 relies on every writer using the lock. All booking writes go through one `BookingService`, the only code allowed to insert or move bookings.
- `exclusive` is fixed at booking time, so lowering a service's capacity must be refused by the API while a future slot holds more bookings than the new capacity.
- Advisory locks are transaction-scoped, which is what makes them safe with a pooler in transaction mode (Neon's PgBouncer).
