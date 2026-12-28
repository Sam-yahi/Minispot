# MiniSpot

A multi-tenant booking platform for daycares. Each daycare gets a public booking page where parents book tours, and a dashboard where staff manage the calendar.

**Status:** Step 4 of 13 (foundation). Accounts, sessions and tenant isolation work and are tested; services, availability and bookings come next.

## Stack

| Layer       | Choice                                                                        |
| ----------- | ----------------------------------------------------------------------------- |
| Web         | React 19, Vite, TypeScript, Tailwind CSS 4, TanStack Query, React Router      |
| API         | Node 22, Express 5, TypeScript, Zod                                           |
| Data        | PostgreSQL 16 (one schema per service), Prisma 7 with the `pg` driver adapter |
| Later steps | Redis + BullMQ (jobs), Socket.io (live dashboard), RabbitMQ (events)          |
| Tests       | Vitest + Supertest against a real Postgres                                    |

## Run it locally

You need Node 22+ and Docker.

```bash
npm install
cp apps/api/.env.example apps/api/.env

npm run db:up            # Postgres, Redis and Mailpit in Docker
npm run db:deploy        # apply the migrations of the 3 services
npm run db:seed          # two demo daycares
npm run dev              # API on :3000, web on http://localhost:5173
```

Log in as `owner@lilas.example.com` or `owner@parc.example.com`, password `minispot-demo-2026`. Or create your own daycare at `/register`.

## Tests

```bash
npm run db:deploy:test   # once: migrate the minispot_test database
npm test
```

The API suite runs against `minispot_test` and empties its tables before every test. It covers registration (including two sign-ups racing for the same email), login without user enumeration, hashed session tokens, expiry and renewal, the CSRF origin check, and **tenant isolation**: owner A asking for daycare B's data gets the same 404 as for an id that doesn't exist.

## Scripts

| Command                                     | What it does                                           |
| ------------------------------------------- | ------------------------------------------------------ |
| `npm run dev`                               | API and web with hot reload                            |
| `npm run lint` / `npm run format`           | ESLint / Prettier                                      |
| `npm run typecheck`                         | TypeScript in every package                            |
| `npm test`                                  | Every test suite                                       |
| `npm run build`                             | Production builds (`apps/api/dist`, `apps/web/dist`)   |
| `npm run db:up` / `db:down`                 | Start / stop the Docker services                       |
| `npm run db:deploy`                         | Apply migrations (identity, scheduling, notifications) |
| `npm run db:seed`                           | Demo data, safe to run again                           |
| `npm run sessions:cleanup -w @minispot/api` | Delete expired sessions                                |

Mailpit's inbox is at http://localhost:8025 (emails arrive in Step 8).

## Layout

```
apps/
  api/                 Express API
    prisma/            one schema + migrations per service, seed, SQL constraint tests
    src/
      config/          environment variables, validated at startup
      lib/             small helpers: errors, crypto, passwords, cookies, logger
      middleware/      session, tenant, CSRF origin check, error handler
      modules/
        identity/      users, daycares, memberships, sessions
        scheduling/    settings now; services, hours and bookings next
    tests/             API tests (real Postgres)
  web/                 React app
packages/
  shared/              Zod schemas and types used by both API and web
docs/                  requirements, database design, ADRs, step walkthroughs
```

Each module follows **routes → controllers → services → repositories**, and only repositories talk to Prisma. Modules never import each other's database client: that boundary is what lets a module become its own service later.

## Design decisions

- [Requirements](docs/01-requirements.md) · [Database design](docs/03-database.md) · [Step 4 walkthrough](docs/04-foundation.md)
- [ADR-003: one Postgres, one schema per service](docs/adr/003-shared-postgres-schema-per-service.md)
- [ADR-005: preventing double bookings](docs/adr/005-preventing-double-bookings.md)
