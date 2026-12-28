# 03 — Database design

**Project:** MiniSpot · **Status:** v1 · December 2026 · **Author:** Samy Yahi
**Decisions:** [ADR-003](adr/003-shared-postgres-schema-per-service.md) · [ADR-005](adr/005-preventing-double-bookings.md)

---

## 1. Summary

MiniSpot uses **one PostgreSQL database split into three Postgres schemas**, one per service: `identity`, `scheduling` and `notifications`. Each service owns its tables, its Prisma schema and its migrations, and never reads another service's tables. That gives the monolith clean boundaries today and lets each service move to its own database later by changing one connection URL.

Two rules are enforced **by the database itself**, not only by code:

- **No double booking.** An exclusion constraint refuses two overlapping, active bookings of a capacity-1 service, even when two API instances race.
- **No cross-tenant references.** Composite foreign keys `(organizationId, id)` make it impossible for daycare A's booking to point to daycare B's service.

Both rules, and 25 others, are verified by `apps/api/prisma/tests/db-constraints.mjs` against a real Postgres 16, including a test where 20 parents book the same slot at once and exactly one succeeds.

---

## 2. How the data is split

| Postgres schema | Service            | Owns                                                   | Talks to others by                                    |
| --------------- | ------------------ | ------------------------------------------------------ | ----------------------------------------------------- |
| `identity`      | Identity & tenancy | Users, daycares, memberships, sessions, invitations    | Publishing `organization.*` and `invitation.*` events |
| `scheduling`    | Scheduling         | Settings, services, hours, closures, bookings, history | Publishing `booking.*` and `settings.updated` events  |
| `notifications` | Notifications      | Daycare display info (copy), email log, handled events | Consuming events only                                 |

### Concept: database per service

In a microservices design, a service's data is private. Other services ask through its API or react to its events; they never join on its tables. If two services shared tables, changing a column in one would silently break the other, and they could no longer be deployed or scaled independently.

Running three schemas in one Postgres is the usual first step: it costs nothing extra on Neon, backups stay simple, and the boundary is already real. There is deliberately **no foreign key between schemas**. `scheduling.Booking.organizationId` is a plain UUID, "owned" by identity. The price is that the database can't check it, so the API checks it (the tenant middleware only ever passes an `organizationId` that came from a valid session or a slug lookup).

### Concept: Postgres schemas

A Postgres _schema_ is a namespace inside one database, like a folder for tables. `identity."User"` and `scheduling."Booking"` live side by side. Each service's connection URL ends with `?schema=<name>`, so its queries and its `_prisma_migrations` table stay in its own namespace.

---

## 3. Entity–relationship diagrams

GitHub renders these Mermaid diagrams. Lines are real foreign keys; a dotted note means "plain UUID owned by another service".

### 3.1 `identity`

```mermaid
erDiagram
    User ||--o{ Membership : "belongs to"
    Organization ||--o{ Membership : "has"
    User ||--o{ Session : "logs in with"
    Organization ||--o{ Invitation : "sends"
    User ||--o{ Invitation : "invited by"

    User {
        uuid id PK
        text email UK "lowercase"
        text passwordHash "argon2id"
        text name
    }
    Organization {
        uuid id PK
        text name
        text slug UK "garderie-des-lilas"
        Locale locale "fr | en"
        OrganizationStatus status "ACTIVE | SUSPENDED"
    }
    Membership {
        uuid userId PK,FK
        uuid organizationId PK,FK
        Role role "OWNER | STAFF"
    }
    Session {
        uuid id PK
        char64 tokenHash UK "SHA-256 of cookie"
        uuid userId FK
        uuid activeOrganizationId "nullable"
        timestamptz expiresAt
    }
    Invitation {
        uuid id PK
        uuid organizationId FK
        text email
        Role role
        char64 tokenHash UK
        timestamptz expiresAt
        timestamptz acceptedAt "nullable"
    }
    OutboxEvent {
        uuid id PK
        uuid organizationId
        text type "organization.created …"
        jsonb payload
        timestamptz publishedAt "nullable"
    }
```

### 3.2 `scheduling`

```mermaid
erDiagram
    Service ||--o{ Booking : "(organizationId, serviceId)"
    Booking ||--o{ BookingEvent : "(organizationId, bookingId)"

    SchedulingSettings {
        uuid organizationId PK "from identity"
        text timezone "America/Toronto"
        bool autoConfirm "US-13"
        int minNoticeMinutes "120"
        int horizonDays "60"
    }
    Service {
        uuid id PK
        uuid organizationId "UK with id"
        text name
        int durationMin "5–480"
        int capacity "1–50"
        AgeGroup ageGroup "nullable"
        timestamptz archivedAt "nullable"
    }
    AvailabilityRule {
        uuid id PK
        uuid organizationId
        smallint dayOfWeek "0 = Sunday"
        smallint startMinute "450 = 07:30"
        smallint endMinute "1020 = 17:00"
    }
    BlockedDate {
        uuid id PK
        uuid organizationId "UK with date"
        date date
        text reason
    }
    Booking {
        uuid id PK
        uuid organizationId
        uuid serviceId FK
        timestamptz startsAt "UTC"
        timestamptz endsAt "UTC"
        int durationMin "copied"
        bool exclusive "capacity was 1"
        BookingStatus status
        BookingSource source "PUBLIC | STAFF"
        text parentName "erasable"
        text parentEmail "erasable"
        text parentPhone "erasable"
        uuid idempotencyKey "UK per org"
        char64 manageTokenHash UK "US-11"
        uuid createdByUserId "staff, from identity"
        timestamptz purgedAt
    }
    BookingEvent {
        uuid id PK
        uuid bookingId FK
        BookingAction action
        ActorType actorType
        uuid actorUserId
        BookingStatus fromStatus
        BookingStatus toStatus
    }
    OutboxEvent {
        uuid id PK
        text type "booking.created …"
        jsonb payload
        timestamptz publishedAt
    }
```

### 3.3 `notifications`

```mermaid
erDiagram
    TenantDirectory {
        uuid organizationId PK "copy from events"
        text name
        text slug
        EmailLocale locale
        text timezone
    }
    EmailMessage {
        uuid id PK
        uuid organizationId
        uuid bookingId "nullable"
        EmailKind kind
        EmailStatus status "SCHEDULED … SENT"
        text recipientEmail "erasable"
        text dedupeKey UK "idempotency"
        timestamptz scheduledFor
        timestamptz sentAt
    }
    ProcessedEvent {
        uuid eventId PK "inbox"
        text type
        timestamptz processedAt
    }
```

---

## 4. Design choices, explained

### 4.1 Primary keys: UUIDv7

Every id is a UUIDv7 generated by Prisma (`@default(uuid(7))`). UUIDs can be created anywhere (any service, any instance) without asking the database, and they don't reveal how many bookings a daycare has, unlike `1, 2, 3…`. Version 7 starts with a timestamp, so new rows land at the end of the index instead of at random places, which keeps inserts fast and makes ids sort by creation time.

### 4.2 Time: `timestamptz` for instants, wall-clock values for rules

- **Instants** (a booking starts at a precise moment) use `TIMESTAMPTZ(3)`. Postgres stores them in UTC. Prisma's default `DateTime` maps to a timestamp _without_ time zone, which is a classic bug, so every `DateTime` here has `@db.Timestamptz(3)`.
- **Opening hours** are not instants. "Monday 07:30" happens at a different UTC time in summer and winter, so a rule stores minutes since midnight in the daycare's timezone (`450` = 07:30). Integers make slot math simple and allow the overlap constraint below. The spec's `"07:30"` strings are only the API format.
- **Closures** use `DATE`, a calendar day with no time.
- The daycare's **timezone** lives in `SchedulingSettings`, because only scheduling needs it to compute slots.

### 4.3 Multi-tenancy inside a service

Every tenant-owned table has `organizationId`, indexed first in composite indexes, because almost every query filters by it. In Step 4, a Prisma client extension adds `where: { organizationId }` automatically.

The database adds a second layer: `Service` has a unique key on `(organizationId, id)`, and `Booking` references it with the **pair** `(organizationId, serviceId)`. A booking can only point to a service of the **same** daycare. The same pattern links `BookingEvent` to `Booking`.

### 4.4 Normalization, and the copies we keep on purpose

Each fact is stored once, with deliberate exceptions:

- `Booking.durationMin` and `Booking.exclusive` are copied from the service **at booking time**. If the owner later changes a tour from 30 to 45 minutes, past bookings keep the duration they really had.
- `notifications.TenantDirectory` copies the daycare's name, slug, locale and timezone from events. That's a **read model**: notifications needs them for every email and must not call identity each time. It may be a few seconds behind, which is fine for an email footer (eventual consistency).

### 4.5 Deleting and erasing

| Situation                    | What happens                                            | Why                                                        |
| ---------------------------- | ------------------------------------------------------- | ---------------------------------------------------------- |
| A service has bookings       | `ON DELETE RESTRICT`; the API sets `archivedAt` instead | History must keep pointing to a real service (US-04)       |
| A booking is cancelled       | Status `CANCELLED`, never deleted                       | The calendar and audit log need it                         |
| Retention period ends        | Personal fields set to `NULL`, `purgedAt` set           | Law 25: destroy personal data once its purpose is achieved |
| A daycare closes its account | All its rows deleted (cascades inside each service)     | Within 30 days, per section 6 of the requirements          |

`Booking_purge_due_idx` is a **partial index** on `endsAt` that only contains bookings not yet purged, so the nightly job finds its work without scanning history. The retention period itself is still an open question in `01-requirements.md` (6 months recommended); the schema works for any value.

### 4.6 History you can trust

`BookingEvent` records who did what (`PARENT`, `STAFF` with their user id, or `SYSTEM`) and the status before and after. A trigger refuses any `UPDATE`, so history can only grow. That answers "who cancelled this?" and fulfils US-14 criterion 5.

### 4.7 The outbox and the inbox

- **Outbox** (`identity.OutboxEvent`, `scheduling.OutboxEvent`): when a booking is created, the event row is inserted **in the same transaction**. Either both exist or neither does, which solves the dual-write problem. A relay publishes unpublished rows (found through a partial index) to the message broker.
- **Inbox** (`notifications.ProcessedEvent`): brokers deliver _at least once_, so the same event can arrive twice. The handler inserts the event id first; if it already exists, it skips. `EmailMessage.dedupeKey` is a second guard so one booking never gets two confirmations.

---

## 5. Constraints and indexes

### 5.1 Rules enforced by Postgres

| Table                     | Rule                                                                       | Error            |
| ------------------------- | -------------------------------------------------------------------------- | ---------------- |
| Booking                   | No overlap between active, exclusive bookings of one service               | `23P01`          |
| Booking                   | `(organizationId, serviceId)` must match a service of the same daycare     | `23503`          |
| Booking                   | `endsAt − startsAt` equals `durationMin`                                   | `23514`          |
| Booking                   | Name + email or phone until purged; email required for public bookings     | `23514`          |
| Booking                   | Staff bookings record `createdByUserId`; cancelled ones have `cancelledAt` | `23514`          |
| Booking                   | One booking per idempotency key per daycare                                | `23505`          |
| AvailabilityRule          | Same day intervals never overlap; `0 ≤ start < end ≤ 1440`                 | `23P01`, `23514` |
| BlockedDate               | One closure per day per daycare                                            | `23505`          |
| Service                   | Duration 5–480 min, capacity 1–50, non-empty name                          | `23514`          |
| User, Invitation, Booking | Emails stored lowercase                                                    | `23514`          |
| Organization              | Slug is lowercase letters, digits and single hyphens, 3–60 characters      | `23514`          |
| Invitation                | One open invitation per email per daycare                                  | `23505`          |
| BookingEvent              | No updates                                                                 | `P0001`          |

The API still validates all of this with Zod first, to return friendly messages. The constraints are the safety net for the bug nobody saw.

### 5.2 Indexes and the query each one serves

| Index                                          | Query                                                     |
| ---------------------------------------------- | --------------------------------------------------------- |
| `Booking (organizationId, startsAt)`           | Dashboard: bookings of my daycare this week               |
| `Booking (serviceId, startsAt)`                | Slot engine: bookings of this service on this day         |
| `Booking_no_double_booking` (GiST)             | Also answers "does anything overlap?" for exclusive slots |
| `Booking_purge_due_idx` (partial)              | Retention job                                             |
| `AvailabilityRule (organizationId, dayOfWeek)` | Slot engine: hours for Monday                             |
| `BlockedDate (organizationId, date)` unique    | "Is this day closed?"                                     |
| `Session tokenHash` unique, `expiresAt`        | Every request; nightly cleanup                            |
| `OutboxEvent_unpublished_idx` (partial)        | Relay: oldest unpublished events                          |
| `EmailMessage_due_idx` (partial)               | Reminder sweeper: due scheduled emails                    |

**Concept: partial index.** An index with a `WHERE` contains only matching rows. The outbox index holds only _unpublished_ events, maybe a dozen rows, instead of millions. Prisma 7 declares them with `@@index([...], where: {...})` behind the `partialIndexes` preview feature, so `migrate dev` knows about them and won't try to drop them.

---

## 6. Preventing double bookings

The full reasoning is in ADR-005. In short, three layers:

1. **Capacity 1 → exclusion constraint.** Postgres refuses the second overlapping row. Ranges are half-open `[start, end)`, so 10:00–10:30 and 10:30–11:00 touch without overlapping. Cancelled bookings don't count.
2. **Capacity > 1 → advisory lock + count.** The booking transaction takes `pg_advisory_xact_lock(hash(serviceId, startsAt))`, counts active overlapping bookings, and inserts only if the count is below capacity. Requests for the **same** slot wait in line; other slots aren't slowed down. The lock is released at commit.
3. **Duplicate requests → idempotency key.** A double click sends the same `Idempotency-Key`; the unique key `(organizationId, idempotencyKey)` returns the existing booking instead of creating another.

**Tested:** 20 simultaneous bookings on a capacity-1 slot → exactly 1 succeeds (the others get `23P01`). 20 simultaneous bookings on a capacity-3 slot with the advisory-lock transaction → exactly 3 succeed.

**Known limits, handled by the API:**

- Lowering a service's capacity must be refused while a future slot holds more bookings than the new capacity.
- Capacity is per service. Two different services can overlap in time; sharing one guide between services is out of scope for v1.

---

## 7. Files and how to run them

```
apps/api/
├── prisma.identity.config.ts        ← one Prisma config per service
├── prisma.scheduling.config.ts
├── prisma.notifications.config.ts
├── .env.example                     ← one URL per service (?schema=…)
└── prisma/
    ├── identity/      schema.prisma + migrations/ (init, constraints)
    ├── scheduling/    schema.prisma + migrations/ (init, constraints)
    ├── notifications/ schema.prisma + migrations/ (init, constraints)
    └── tests/db-constraints.mjs     ← 27 checks against a real database
```

Each service has two migrations: `init`, generated by Prisma from the schema, and `constraints`, written by hand for what Prisma can't express (CHECKs, exclusion constraints, the trigger). Future custom SQL follows the same workflow: `npx prisma migrate dev --create-only --config …`, edit, then apply.

```bash
cp .env.example .env
npm i -D prisma@7 && npm i @prisma/client@7 @prisma/adapter-pg@7 pg

# apply (each service separately)
npx prisma migrate dev --config prisma.identity.config.ts
npx prisma migrate dev --config prisma.scheduling.config.ts
npx prisma migrate dev --config prisma.notifications.config.ts

# prove the rules hold (use a scratch database: the test inserts rows)
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/minispot node prisma/tests/db-constraints.mjs
```

In code (Step 4), each service creates its own client with the Postgres adapter and its schema:

```ts
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/scheduling/client";

const adapter = new PrismaPg(
  { connectionString: process.env.SCHEDULING_DATABASE_URL },
  { schema: "scheduling" },
);
export const schedulingDb = new PrismaClient({ adapter });
```

---

## 8. Resources

- [PostgreSQL: Constraints](https://www.postgresql.org/docs/current/ddl-constraints.html) — CHECK, unique, foreign key and exclusion constraints
- [PostgreSQL: Range types](https://www.postgresql.org/docs/current/rangetypes.html) — `tstzrange` and the reservation example
- [PostgreSQL: Partial indexes](https://www.postgresql.org/docs/current/indexes-partial.html)
- [PostgreSQL: Schemas](https://www.postgresql.org/docs/current/ddl-schemas.html)
- [Prisma: Multi-schema](https://www.prisma.io/docs/orm/prisma-schema/data-model/multi-schema)
- [Prisma: Indexes (partial indexes)](https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/indexes)
- [Prisma: Upgrade to v7](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7) — `prisma.config.ts` and driver adapters
- [microservices.io: Database per service](https://microservices.io/patterns/data/database-per-service.html)
- [microservices.io: Transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html)
