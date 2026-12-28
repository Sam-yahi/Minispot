# ADR-003: One Postgres database, one schema per service, `organizationId` on every row

**Status:** Accepted · December 17, 2026

## Context

MiniSpot is multi-tenant: about 2,000 daycares share the platform, and one daycare must never see another's data (NFR-02). I am also building it with microservices as a learning goal (identity, scheduling, notifications), extracted progressively from a modular monolith.

Two questions had to be answered together:

1. How to isolate **tenants** (daycares) from each other.
2. How to isolate **services** from each other.

## Options considered

**Tenants**

| Option                           | Isolation                        | Cost at 2,000 daycares                          |
| -------------------------------- | -------------------------------- | ----------------------------------------------- |
| Database per daycare             | Strongest                        | 2,000 databases to migrate, back up and pay for |
| Schema per daycare               | Strong                           | 2,000 schemas; every migration runs 2,000 times |
| Shared tables + `organizationId` | Enforced by code and constraints | One migration, one backup                       |

**Services**

| Option                               | Boundary                                    | Cost now                                              |
| ------------------------------------ | ------------------------------------------- | ----------------------------------------------------- |
| One schema, shared tables            | None: any module can join any table         | Lowest, but extraction later is painful               |
| One schema per service, one database | Real: no cross-schema joins or foreign keys | Free on Neon, one backup                              |
| One database per service now         | Real and physical                           | Three databases, three connection pools, from day one |

## Decision

- **Tenants:** shared tables with `organizationId` on every tenant-owned row, scoped automatically by a Prisma client extension, and backed by composite foreign keys `(organizationId, id)` so a row can never reference another daycare's row.
- **Services:** one Postgres database with three schemas (`identity`, `scheduling`, `notifications`). Each service has its own Prisma schema, migrations folder and connection URL (`?schema=…`). No foreign keys or joins across schemas; services exchange data through events (transactional outbox, idempotent inbox).

## Consequences

**Good**

- One migration per service covers every daycare; backups and hosting stay cheap.
- Service boundaries are real today, so extracting a service later means changing one URL, not rewriting queries.
- Cross-tenant references are impossible at the database level, not only "unlikely" in code.

**Bad, accepted**

- A missing `organizationId` filter in code could leak data between daycares. Mitigated by the Prisma extension, the isolation tests in CI (US-06) and, later, Row-Level Security as a stretch goal.
- `organizationId` in scheduling and notifications can't be checked by a foreign key; the API must only pass ids that came from a valid session or slug lookup.
- Notifications keeps a copy of daycare names and timezones (`TenantDirectory`) that can be a few seconds behind.
- One noisy daycare shares database resources with everyone. Acceptable at the estimated load (under 1 write per second).

**Revisit when** a large client needs contractual isolation (move it to its own schema or database), or one service's load justifies its own database.
