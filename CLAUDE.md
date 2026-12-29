# MiniSpot: context for Claude Code

Read this first in every session. It replaces the planning conversations that happened outside this repo.

## The project and the person

- **MiniSpot** is a multi-tenant booking platform for daycares: each daycare (tenant) has a public page where parents book tours, and a dashboard where staff manage bookings.
- It is **Samy Yahi's portfolio project**, built to get hired as a junior full-stack developer and to learn system design. When you make a design choice, explain the concept in plain words and name the trade-off. Prefer teaching over silently doing.
- Sam works on **Windows** (PowerShell, paths with spaces such as `E:\web dev\projects\minispot\minispot`) with about 10 hours a week. Give Windows-friendly commands.
- Target: portfolio-ready around **late March 2027**.

## Stack (pinned on purpose)

Node 22.18+ (24 LTS recommended) · npm workspaces · TypeScript 6 · Express 5 · Zod 4 · **Prisma 7.10.1** with `@prisma/adapter-pg` (do not upgrade to Prisma 8 without asking: it is a planned, separate change) · PostgreSQL 16 · React 19 · Vite 8 · Tailwind CSS 4 · TanStack Query 5 · React Router 7 · Vitest + Supertest. Later steps: Redis + BullMQ, Socket.io, RabbitMQ.

## Architecture decisions (do not change without discussing)

- **Modular monolith first, microservices extracted later** (strangler pattern): `identity` → `scheduling` stays the core → `notifications` is extracted first, then `identity` + an API gateway.
- **One Postgres database, one schema per service** (`identity`, `scheduling`, `notifications`), each with its own Prisma schema, migrations and URL (`?schema=…`). **No foreign keys, joins or imports across services.** Services share data through events (transactional outbox + idempotent inbox). See ADR-003.
- **Layering** in each module: routes → controllers → services → repositories. Only repositories call Prisma. Controllers parse input with the shared Zod schemas and contain no business rules.
- **Shared validation**: form rules live in `packages/shared` and are used by both web and API.
- **Auth**: server-side sessions in an httpOnly cookie, not JWT. Store only `sha256(token)`. argon2id for passwords. Same error for unknown email and wrong password.
- **Multi-tenancy**:
  - The tenant comes **only from the session** (`activeOrganizationId`), never from the URL, headers or body.
  - Membership is re-checked on every request (`requireTenant`).
  - Request handlers use `req.tenant.scheduling` (`forTenant()`), which adds `organizationId` to every query. Create rows with plain ids, not nested `connect`. Raw SQL is not scoped.
  - Cross-tenant access answers **404, never 403**.
  - Every new tenant-owned feature needs an isolation test.
- **Double bookings** (ADR-005): exclusion constraint for capacity-1 services; advisory lock + count inside the booking transaction for capacity > 1; `Idempotency-Key` header for duplicate requests. All booking writes go through one `BookingService`.

## Database conventions

- Every `DateTime` is `@db.Timestamptz(3)` (UTC). Opening hours are **minutes since midnight** in the daycare's timezone (07:30 = 450). Closures are `DATE`. The timezone lives in `scheduling.SchedulingSettings`.
- Ids are UUIDv7 (`@default(uuid(7))`).
- Rules Prisma can't express (CHECK, exclusion constraints, triggers) go in a hand-written migration: `npx prisma migrate dev --create-only --config prisma.<service>.config.ts`, then edit the SQL.
- Partial indexes use the `partialIndexes` preview feature (`@@index([...], where: {...})`).
- Services are archived (`archivedAt`), bookings are cancelled; neither is deleted. Personal data is erased by a retention job (`purgedAt`).

## Product decisions already made (docs/01-requirements.md)

- Auto-confirm is a per-daycare setting, **off by default** (US-13).
- Parents can **cancel or reschedule** from a "manage my visit" link in their email (US-11); only the link token's hash is stored.
- Staff can **add bookings by hand** (US-14): same capacity rules, no minimum-notice rule, phone-only contact allowed, `createdByUserId` recorded.
- Public bookings: at least 2 hours' notice, at most 60 days ahead.
- **Still open:** retention period for parent data (6 months after the visit recommended).

## Commands (from the repo root)

```
npm install
npm run db:up            # Docker: Postgres, Redis, Mailpit (needs Docker Desktop running)
npm run db:deploy        # migrations of the 3 services
npm run db:seed          # demo: owner@lilas.example.com / owner@parc.example.com, password minispot-demo-2026
npm run dev              # API :3000, web http://localhost:5173
npm run db:deploy:test   # once, for the minispot_test database
npm test                 # real Postgres; tables are emptied before each test
npm run lint && npm run typecheck && npm run format:check && npm run build
```

## How we work

- **Tests first for business rules**, against the real test database (never mocks for isolation or concurrency). Name tests after the user story or rule they prove.
- **Git**: one branch and one pull request per feature; CI must pass; never push to `main`. Commits are authored as `Samy Yahi <yahi.samy.lp2@gmail.com>`.
- Write an ADR in `docs/adr/` for every important decision. Each roadmap step ends with a `docs/NN-*.md` walkthrough explaining the code and its concepts.
- Keep code comments explaining _why_, in plain English.

## Roadmap status (13 steps)

| Step                                                       | Status                                                                                                                                                               |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Requirements and capacity (100k users ≈ 100 req/s peak) | Done: `docs/01-requirements.md`                                                                                                                                      |
| 2. Architecture                                            | **To do by Sam:** C4 diagrams, ADR-001 (microservices extracted from a modular monolith), ADR-002 (sessions vs JWT), ADR-004 (Redis and what happens when it's down) |
| 3. Database design                                         | Done: `docs/03-database.md`, ADR-003, ADR-005                                                                                                                        |
| 4. Foundation (auth, tenancy, CI)                          | Done except **deploying the walking skeleton** (Render/Fly + Neon + Vercel, on subdomains of one domain)                                                             |
| 5. Availability engine                                     | **Next**                                                                                                                                                             |
| 6. Booking and concurrency                                 | Booking transaction, idempotency, rate limiting, public page with SEO tags, concurrency tests                                                                        |
| 7. Dashboard and real time                                 | Week calendar, booking drawer, Socket.io rooms per daycare + Redis adapter, staff invitations                                                                        |
| 8. Jobs and email                                          | Outbox relay, message broker, BullMQ, confirmation + reminder emails, extract `notifications`                                                                        |
| 9. Frontend design system                                  | Tokens, accessible components, Storybook, French/English (react-i18next)                                                                                             |
| 10. Performance                                            | Seed 600k bookings, k6 at 100 req/s, EXPLAIN ANALYZE, cursor pagination, pooling                                                                                     |
| 11. Security and reliability                               | OWASP review, login rate limit, Sentry, audit log, retention job, restore drill                                                                                      |
| 12. CI/CD and deployment                                   | Environments, migrations in the pipeline, cookie/domain setup                                                                                                        |
| 13. Make it hireable                                       | README, demo video, case-study post, interview stories                                                                                                               |

### Step 5 in detail (next)

- Services CRUD (OWNER creates/archives, STAFF reads); refuse lowering capacity below existing future bookings.
- `PATCH /scheduling/availability` replaces the week of rules in one transaction (no overlaps per day).
- Blocked dates CRUD (warn when a confirmed booking exists that day).
- `computeSlots()` as a **pure function** (no database, no HTTP) using Luxon, with table-driven tests including the DST days **Nov 1, 2026** and **Mar 14, 2027** (America/Toronto).
- `GET /public/:slug/availability` with a short Redis cache (cache-aside, 60 s TTL) and invalidation on changes.
- End with `docs/05-availability.md`.

## Docs

`docs/01-requirements.md` (user stories US-01…US-14, NFR-01…NFR-14) · `docs/03-database.md` · `docs/04-foundation.md` · `docs/adr/`
