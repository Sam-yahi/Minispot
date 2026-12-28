# 04 — Foundation: how the code works

**Step 4 of the roadmap** · December 2026 · Samy Yahi

A daycare owner can sign up, log in and log out. Every request knows which daycare it works for, and the code makes it impossible to read another daycare's data by mistake. 42 automated tests prove it (33 API + 9 shared), against a real Postgres.

---

## 1. Read the code in this order

1. `packages/shared/src/schemas/auth.ts`: the rules for every form, shared by browser and API.
2. `apps/api/src/config/env.ts`: every setting, checked at startup.
3. `apps/api/src/app.ts`: the middleware chain. Read it top to bottom: it **is** the request's journey.
4. `apps/api/src/middleware/session.ts` and `tenant.ts`: who is calling, and for which daycare.
5. `apps/api/src/modules/identity/services/auth.service.ts`: register and login.
6. `apps/api/src/modules/identity/services/session.service.ts`: tokens, hashing, expiry.
7. `apps/api/src/modules/scheduling/db.ts`: the Prisma extension that scopes every query.
8. `apps/api/tests/tenant-isolation.test.ts`: the proof.
9. `apps/web/src/features/auth/session.ts`: how the React app knows who is logged in.

---

## 2. The journey of one request

`GET /scheduling/settings`, sent by the dashboard:

```mermaid
flowchart TD
    B[Browser: fetch /api/scheduling/settings<br/>credentials: include] --> V[Vite proxy in dev<br/>strips /api]
    V --> L[pino-http: log + X-Request-Id]
    L --> H[helmet, cors, express.json, cookie-parser]
    H --> O{originCheck<br/>GET is safe}
    O --> S[loadSession<br/>cookie → SHA-256 → Session row → req.auth]
    S --> T{requireTenant<br/>membership still active?}
    T -- no --> E[errorHandler → 401 / 403 JSON]
    T -- yes --> C[route handler<br/>req.tenant.scheduling]
    C --> X[forTenant client adds<br/>WHERE organizationId = tenant]
    X --> P[(Postgres<br/>schema scheduling)]
    P --> R[200 JSON]
```

Every arrow is one line in `app.ts` or one middleware file. Anything thrown along the way lands in `errorHandler`, the only place that writes error responses.

---

## 3. The concepts, one by one

### Shared validation (monorepo)

`registerSchema` lives in `packages/shared`. The React form uses it for instant errors; the API uses the same object for the real check. A rule changed in one place changes everywhere, and the browser and server can never disagree. `npm` workspaces link the package, so both apps import `@minispot/shared` like any library.

### Configuration that fails fast

`env.ts` parses `process.env` with Zod when the API starts. A missing `WEB_ORIGIN` stops the process with a readable message, instead of a confusing bug in the first request that needs it.

### Passwords: argon2id

A password is never stored, only its argon2id hash. Hashing is deliberately slow (tens of milliseconds) and uses 19 MiB of memory, so someone who steals the database can try only dozens of guesses per second per CPU core, instead of billions with a fast hash. The parameters follow OWASP's minimum.

### Sessions: random token in, hash stored

On login, `generateToken()` makes 32 random bytes. The browser receives them in the cookie; the database receives only `sha256(token)`. If the database leaks, the attacker gets hashes they can't turn back into cookies. SHA-256 is enough here because the token is random: unlike a password, there is nothing to guess.

**Why sessions and not JWT?** Logging out deletes the row and the session is dead instantly, everywhere. A JWT stays valid until it expires. For a dashboard, revocation matters more than avoiding one database read. (That's your ADR-002 to write.)

### The cookie's flags

| Flag                          | Protects against                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------- |
| `HttpOnly`                    | JavaScript (and so an XSS bug) can't read the token: `document.cookie` comes back empty.       |
| `Secure` (production)         | The cookie never travels over plain HTTP.                                                      |
| `SameSite=Lax`                | Not sent on cross-site POSTs, the first CSRF defense.                                          |
| `__Host-` prefix (production) | The browser refuses it unless Secure, Path=/ and no Domain, so a subdomain can't overwrite it. |

### Sliding expiry

A session lasts 30 days. When someone uses it with less than 15 days left, it's pushed back to 30 and the cookie is re-sent. Daily users stay logged in; a forgotten laptop's session still dies. Expired rows are deleted on sight and by `npm run sessions:cleanup` (a nightly job in Step 8).

### CSRF: two layers

A malicious site can make your browser send a POST to MiniSpot with your cookie attached. Layer 1: `SameSite=Lax` stops the cookie on cross-site POSTs. Layer 2: `originCheck` refuses any POST, PATCH or DELETE whose `Origin` header isn't our web app. Browsers always set `Origin` on those requests and pages can't fake it.

### No user enumeration

"Unknown email" and "wrong password" give the same 401 with the same message. The login also runs one argon2 check even when the email doesn't exist (`getDummyHash()`), so the response time doesn't give it away either.

### Registration: one transaction, plus an outbox event

`register()` creates the User, the Organization, the OWNER Membership, an `organization.created` outbox row and the session **inside one transaction**. If anything fails, nothing is saved: no daycare without an owner.

Two people choosing "Garderie du Parc" at the same second both see the slug as free; the second insert hits the unique index (Prisma error `P2002`), and the loop retries with `-2`. The test `handles two sign-ups racing…` fires 4 at once and gets 4 different slugs.

### The tenant comes from the session, only

`requireTenant` reads the daycare from `session.activeOrganizationId`, never from a URL, header or body, which the browser controls. Then it re-checks the membership **on every request**: removing a staff member, or suspending a daycare, takes effect on their very next click. The test sends `?organizationId=B` and `X-Organization-Id: B` and still gets daycare A's data.

### The Prisma tenant extension

`forTenant(orgId)` returns a Prisma client where every query on a scheduling model gets `organizationId` added: to `where` for reads, updates and deletes, to `data` for creates. A handler can't forget the filter because it never writes it. Even `service.deleteMany()` with no filter deletes only the tenant's rows. Two limits, written in the file: create rows with plain ids (not nested `connect`), and raw SQL isn't scoped.

### 404, not 403, across tenants

Owner A asking for daycare B gets exactly the same body as for an id that doesn't exist, or for a malformed id. Answering 403 would confirm "this exists, but it's not yours".

### One error handler

Controllers just `throw`. Express 5 forwards errors from async handlers automatically. `errorHandler` turns a `ZodError` into a 400 with `fields`, an `AppError` into its status and code, Prisma's "not found" into a 404, broken JSON into a 400, and everything else into a 500 with a generic message, while the real error and stack go to the log.

### Logs without secrets

Every request is logged as one JSON line with a request id (also returned as `X-Request-Id`). `redact` replaces cookies, `Set-Cookie`, passwords and tokens with `[redacted]` before anything is written.

### Health checks and graceful shutdown

`/health/live` says "the process runs"; `/health/ready` also pings both database clients. The host only sends traffic to a ready instance. On deploy it sends `SIGTERM`: the server stops accepting requests, finishes the current ones, closes the pools, then exits.

### Tests against a real database

The API tests use Supertest to send real HTTP requests to `createApp()`, against the `minispot_test` database, emptied before every test. A mock would happily "pass" a cross-tenant leak or a race condition; Postgres won't. The global setup refuses to run against a database whose name doesn't end in `_test`.

---

## 4. Learn by breaking it

Do these on a branch; each takes 10–20 minutes.

1. **Break the isolation.** In `scheduling/db.ts`, comment out the line `scoped.where = { …, organizationId }`. Run `npm test` and read which tests fail and why. Put it back.
2. **See the SQL.** In `identity/db.ts`, add `log: ["query"]` to `new PrismaClient({ … })`. Log in and read the queries Prisma sends.
3. **Inspect the cookie.** In the browser's dev tools (Application → Cookies), find `minispot_session`, its flags, and its expiry. Then type `document.cookie` in the console.
4. **Add a feature.** `POST /auth/password`: check the current password, save the new hash, and delete the user's _other_ sessions. Write the test first.
5. **Write ADR-002** (sessions instead of JWT) from section 3 in your own words.

---

## 5. Not built yet, on purpose

| Missing                               | Arrives in                           |
| ------------------------------------- | ------------------------------------ |
| Rate limiting on login and booking    | Step 6 (booking) and Step 11 (login) |
| Staff invitations                     | Step 7                               |
| Outbox relay, message broker, emails  | Step 8                               |
| Email verification and password reset | Step 11                              |
| French / English UI                   | Step 9                               |

## 6. To close Step 4

- [ ] Run it locally (README), then `npm test`: 33 API tests and 9 shared tests should pass.
- [ ] Push to GitHub and turn on branch protection for `main` (require the CI check).
- [ ] Deploy the walking skeleton (API on Render or Fly, database on Neon, web on Vercel), on subdomains of one domain you own (Step 12 explains why).
