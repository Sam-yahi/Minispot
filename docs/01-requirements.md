# 01 — Requirements

**Project:** MiniSpot — multi-tenant booking platform for daycares
**Status:** Draft v1 · November 2026
**Author:** Samy Yahi

---

## 1. Purpose

MiniSpot lets any daycare create an account, publish its services and opening hours, and let parents book tours and appointments online. Each daycare (tenant) gets a public booking page at `/[slug]` and a private dashboard for its staff.

This document lists **who** uses the system, **what** it must do (functional requirements as user stories), **how well** it must do it (non-functional requirements), and **what is out of scope** for now.

---

## 2. Users and roles

| Role       | Account? | Scope                                             | Main goal                                            |
| ---------- | -------- | ------------------------------------------------- | ---------------------------------------------------- |
| **Parent** | No       | One booking at a time, on a daycare's public page | Book a visit quickly, without phoning                |
| **Staff**  | Yes      | One daycare                                       | Manage the calendar and bookings                     |
| **Owner**  | Yes      | One daycare                                       | Configure the daycare, its services, hours and staff |

A user can belong to more than one daycare through `Membership`, with one role per daycare.

---

## 3. User stories

Priority: **Must** = needed for the first public version · **Should** = planned, can slip.
Phase = the roadmap step where the story is built.

### 3.1 Owner

#### US-01 — Create a daycare account · Must · Step 4

**As an** owner, **I want** to create an account for my daycare **so that** I can start taking bookings online.

1. **Given** I am on the sign-up page, **when** I enter my name, email, password and daycare name, **then** a User, an Organization and an OWNER Membership are created together, and I am logged in.
2. **Given** my daycare is named "Garderie des Lilas", **when** the account is created, **then** its public page is `/garderie-des-lilas`; if that slug is taken, a suffix is added (`/garderie-des-lilas-2`).
3. **Given** the email is already registered, **when** I submit, **then** I see a generic error and no second account is created.
4. **Given** my password has fewer than 10 characters, **when** I submit, **then** the form shows the rule before sending.

#### US-02 — Set weekly opening hours · Must · Step 5

**As an** owner, **I want** to set my weekly opening hours **so that** parents only see times when we're open.

1. **Given** I set Monday 07:30–11:30 and 13:00–17:00, **when** I save, **then** both intervals are stored for Monday.
2. **Given** two intervals overlap on the same day, **when** I save, **then** I see an error and nothing is saved.
3. **Given** I change the hours, **when** a parent loads the page afterwards, **then** the new slots appear (no stale cache beyond 60 seconds).

#### US-03 — Block closure days · Must · Step 5

**As an** owner, **I want** to block holidays and closures **so that** nobody books a day we're closed.

1. **Given** I block Dec 25, 2026 with the reason "Noël", **when** a parent picks that date, **then** they see "Closed on this day" and no slots.
2. **Given** a date is already blocked, **when** I block it again, **then** I see that it is already blocked.
3. **Given** a confirmed booking exists on a date, **when** I try to block that date, **then** I am warned and must cancel or move the booking first.

#### US-04 — Create a service · Must · Step 5

**As an** owner, **I want** to create a "Tour" service with a duration and capacity **so that** slots match how long a visit takes and how many families fit.

1. **Given** I create "Tour" with 30 minutes and capacity 1, **when** a parent views Monday 9:00–12:00, **then** they see 6 slots from 9:00 to 11:30.
2. **Given** capacity is 3, **when** 2 families have booked 10:00, **then** 10:00 is still offered.
3. **Given** a service has future bookings, **when** I try to delete it, **then** I am offered to archive it instead.

#### US-05 — Invite a staff member · Should · Step 7

**As an** owner, **I want** to invite a staff member by email **so that** they can manage bookings without my password.

1. **Given** I enter an email and the STAFF role, **when** I send the invite, **then** the person receives an email with a link valid for 7 days.
2. **Given** the person opens the link, **when** they set a password (or log in), **then** they become STAFF of my daycare only.
3. **Given** the link has expired or was already used, **when** it is opened, **then** an error explains how to ask for a new one.

#### US-06 — Keep my data private from other daycares · Must · Step 4

**As an** owner, **I want** to be sure no other daycare can see or change my data **so that** families' information stays private.

1. **Given** I am the owner of daycare A, **when** I request any booking, service or setting of daycare B by its ID, **then** I get 404 and no data.
2. **Given** I am logged in to daycare A, **when** a new booking arrives at daycare B, **then** I receive no real-time event.
3. This story is verified by an automated test that runs on every pull request.

#### US-13 — Choose automatic confirmation · Must · Step 6

**As an** owner, **I want** to choose whether new bookings are confirmed automatically **so that** families get an instant answer when we don't need to review each request.

1. **Given** auto-confirm is on, **when** a parent books, **then** the booking is created as CONFIRMED and the email says "Your visit is confirmed".
2. **Given** auto-confirm is off (the default), **when** a parent books, **then** the booking is created as PENDING and the email says "Request received — the daycare will confirm".
3. **Given** either setting, **when** slots are computed, **then** PENDING and CONFIRMED bookings both count against capacity.
4. **Given** I change the setting, **then** it applies to new bookings only; existing PENDING bookings stay PENDING.

### 3.2 Staff

#### US-07 — See new bookings instantly · Must · Step 7

**As a** staff member, **I want** new bookings to appear on the calendar instantly **so that** I don't double-schedule a tour.

1. **Given** I have the week calendar open, **when** a parent books a slot this week, **then** it appears within 2 seconds without a page reload, with a notification.
2. **Given** my connection drops and comes back, **when** it reconnects, **then** the calendar refreshes and shows bookings made while I was offline.
3. All times are shown in the daycare's timezone.

#### US-08 — Manage a booking · Must · Step 6

**As a** staff member, **I want** to confirm, cancel, reschedule or mark a visit as a no-show **so that** the calendar reflects what really happens.

1. **Given** a PENDING booking, **when** I confirm it, **then** its status becomes CONFIRMED and the parent is emailed.
2. **Given** a CONFIRMED booking that has passed, **when** I mark it as no-show, **then** its status becomes NO_SHOW.
3. **Given** a CANCELLED booking, **when** I try to confirm it, **then** the action is refused (only allowed status changes are possible).
4. **Given** I reschedule to a slot that is full, **when** I save, **then** I see "This time is no longer available" and the booking is unchanged.

#### US-14 — Add a booking by hand · Must · Step 6

**As a** staff member, **I want** to add a booking by hand **so that** families who phone or walk in appear on the same calendar.

1. **Given** I pick a service and a free slot, **when** I enter the parent's name and at least an email or a phone number, **then** the booking is created as CONFIRMED with source "staff".
2. **Given** the slot is full, **when** I save, **then** I see "This time is no longer available" — staff follow the same capacity rules as parents.
3. **Given** the slot starts in less than 2 hours, **when** I save, **then** the booking is accepted (the minimum-notice rule applies to the public page only).
4. **Given** I entered an email, **then** the parent gets the confirmation and reminder emails; with a phone number only, no email is sent.
5. **Given** the booking is created, **then** the audit log records which staff member added it.

### 3.3 Parent

#### US-09 — Book a visit · Must · Step 6

**As a** parent, **I want** to book a tour in a free time slot **so that** I can visit the daycare without phoning during work hours.

1. **Given** the daycare is open Monday 9:00–12:00 and tours last 30 min, **when** I pick a Monday, **then** I see 6 slots from 9:00 to 11:30.
2. **Given** the 10:00 slot is already booked, **when** I view that Monday, **then** 10:00 is not offered.
3. **Given** the daycare closed that date, **when** I pick it, **then** I see "Closed on this day" and no slots.
4. **Given** another parent books 10:00 while I'm filling the form, **when** I submit, **then** I see "This time was just taken" and the list refreshes.
5. **Given** I double-click "Book" or my network retries, **when** the requests arrive, **then** only one booking is created.
6. **When** my booking succeeds, **then** I see a confirmation screen and receive an email within 1 minute: "confirmed" if the daycare auto-confirms, otherwise "request received" (see US-13).

#### US-10 — Get a reminder · Must · Step 8

**As a** parent, **I want** a reminder the day before my visit **so that** I don't forget it.

1. **Given** my visit is Tuesday at 10:00, **when** it is Monday at 10:00, **then** I receive a reminder email.
2. **Given** my booking was cancelled or moved, **when** the old reminder time arrives, **then** no reminder is sent for the old time.
3. **Given** I booked less than 24 hours ahead, **then** no reminder is sent (the confirmation is enough).

#### US-11 — Cancel or reschedule my visit · Should · Step 8

**As a** parent, **I want** to cancel or move my visit from a link in my email **so that** I can adapt to my schedule and the old slot frees up for another family.

1. **Given** I open the "Manage my visit" link, **when** I choose cancel and confirm, **then** the booking becomes CANCELLED and the slot is offered again.
2. **Given** I choose reschedule, **when** I pick a new date, **then** I only see free slots for the same service, with the same notice and horizon rules as a new booking.
3. **Given** I pick a free slot, **when** I confirm, **then** the move happens in one transaction: the new slot is taken, the old slot is freed, and the reminder is rescheduled.
4. **Given** someone takes that slot while I'm choosing, **when** I confirm, **then** I see "This time was just taken" and my original booking is unchanged.
5. **Given** the move succeeds, **then** its status follows the auto-confirm setting (US-13), I receive an updated email, and staff see the change live.
6. **Given** the visit has already started, **when** I open the link, **then** I see that it can no longer be changed online.
7. The link works without an account but cannot be guessed (random token, only its hash stored).

#### US-12 — Use my language · Must · Step 9

**As a** parent, **I want** to see the booking page in French or English **so that** I understand every step.

1. **Given** the daycare's locale is French, **when** I open its page, **then** it is in French, with a visible switch to English.
2. **Given** I switch to English, **when** I book, **then** my confirmation email is also in English.
3. Dates and times follow the chosen language (e.g. "mardi 10 h 00" / "Tuesday 10:00 AM").

---

## 4. Non-functional requirements

| ID     | Category             | Requirement                                                                                                                                     | How it is checked                                                                |
| ------ | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| NFR-01 | Correctness          | Zero double bookings: a slot never holds more bookings than the service capacity                                                                | Concurrency test: 20 parallel requests on a capacity-1 slot → exactly 1 succeeds |
| NFR-02 | Tenant isolation     | Zero cross-tenant reads or writes; other tenants' records answer 404                                                                            | Isolation tests in CI on every pull request                                      |
| NFR-03 | Performance          | p95 latency < 300 ms for `GET /public/:slug/availability`, < 500 ms for creating a booking, at 100 req/s                                        | k6 load test (Step 10)                                                           |
| NFR-04 | Availability         | 99.9% monthly uptime for the public booking page (≈ 43 min of downtime per month)                                                               | External uptime monitor                                                          |
| NFR-05 | Scalability          | Support 2,000 daycares and ~100k users per month by adding API instances, without code changes                                                  | Stateless API; load test with 2 instances                                        |
| NFR-06 | Async work           | Emails never block a request; confirmation delivered within 1 minute; failed sends retried 5 times with backoff                                 | Queue tests; Mailpit in development                                              |
| NFR-07 | Security             | Passwords hashed with argon2id; session cookie `HttpOnly`, `Secure`, `SameSite=Lax`; only the token hash stored                                 | Code review; OWASP checklist (Step 11)                                           |
| NFR-08 | Abuse protection     | Public booking limited to 5 per 10 minutes per IP; login limited per IP and per email                                                           | Rate-limit tests                                                                 |
| NFR-09 | Time handling        | All instants stored in UTC; slots computed in the daycare's timezone, including daylight-saving days (Nov 1, 2026 and Mar 14, 2027 in Montreal) | Unit tests on both dates                                                         |
| NFR-10 | Accessibility        | WCAG 2.1 AA: keyboard navigation, labels, 4.5:1 text contrast; Lighthouse accessibility ≥ 90                                                    | Lighthouse and axe audits                                                        |
| NFR-11 | Mobile               | Public booking flow usable from 360 px wide screens                                                                                             | Manual test on a phone                                                           |
| NFR-12 | Internationalization | All UI text and emails in French and English                                                                                                    | No hard-coded strings (lint check)                                               |
| NFR-13 | Observability        | Structured logs with a request ID; errors reported to an error tracker; no personal data or secrets in logs                                     | Log review                                                                       |
| NFR-14 | Recoverability       | Data loss at most 1 hour (RPO) and service restored within 4 hours (RTO) after a database failure                                               | One restore drill, documented in the runbook                                     |

**RPO** (recovery point objective) = how much recent data you can afford to lose. **RTO** (recovery time objective) = how long you can afford to be down.

---

## 5. Capacity estimate

The assumptions below can be adjusted; the conclusion is that scale is modest and correctness is the real challenge.

| Quantity           | Assumption                                      | Result                                   |
| ------------------ | ----------------------------------------------- | ---------------------------------------- |
| Daycares (tenants) | 2,000 daycares, 3 staff accounts each           | 6,000 staff users                        |
| Parents            | 95,000 visitors per month, ~15 API calls each   | ~1.4M requests/month, ~0.6 req/s average |
| Peak traffic       | 10× average in evenings, then 15× safety margin | Design for ~100 req/s                    |
| Live dashboards    | 2,000 staff online at peak                      | ~2,000 open WebSocket connections        |
| Bookings           | 50,000 per month                                | Under 1 write/s, even at peak            |
| Storage            | ~1 KB per booking with indexes                  | ~0.6 GB per year                         |
| Emails             | Confirmation + reminder per booking             | ~100,000 per month                       |

**Conclusion:** one PostgreSQL database and two small API instances handle this load with a wide margin. The design focuses on correctness (no double bookings, no data leaks), stateless servers so more instances can be added, and caching for read-heavy endpoints.

---

## 6. Privacy and personal data

MiniSpot stores personal information about parents and, indirectly, children. In Quebec, Law 25 applies to personal information. The rules below follow the principle of collecting only what is needed. _This section is a design guide, not legal advice._

| Data                          | Who              | Why it is collected                      | Retention                                              |
| ----------------------------- | ---------------- | ---------------------------------------- | ------------------------------------------------------ |
| Name, email, password hash    | Owners and staff | Account and login                        | While the account is active                            |
| Parent name, email, phone     | Parents          | Confirm the visit and contact the family | Erased after the retention period (see open questions) |
| Child age group (e.g. "18m+") | Parents          | Match the visit to the right group       | Erased with the booking's personal data                |
| IP address                    | Everyone         | Rate limiting and security logs          | 30 days                                                |

Rules:

- No child name, date of birth or health information is collected.
- Each daycare can export its own data.
- Personal data never appears in logs, URLs or error reports.
- Parents see a short privacy notice on the booking form, explaining what is collected and why.

---

## 7. Constraints

- **Stack:** React + Vite + TypeScript + Tailwind; Express + TypeScript; PostgreSQL + Prisma; Redis + BullMQ; Socket.io; Zod shared between frontend and backend.
- **Architecture:** modular monolith (API + separate worker process) whose modules are extracted into services step by step (identity, scheduling, notifications); one PostgreSQL database with one schema per service, and `organizationId` on every tenant-owned table.
- **Authentication:** server-side sessions in httpOnly cookies, not JWT in localStorage.
- **Budget:** free or low-cost hosting tiers (Neon, Render or Fly, Vercel).
- **Time:** about 10 hours per week, 16 weeks (Nov 2, 2026 to Feb 21, 2027).

---

## 8. Out of scope (Phase 2)

These are deliberately not built now, to keep the first version small and finished:

- Payments and deposits (Stripe)
- Parent waitlist
- SMS reminders
- Google Calendar sync
- Daycares with several locations
- Custom subdomains per daycare
- Reviews and ratings
- Parent accounts (parents book without an account in v1)

---

## 9. Assumptions and open questions

**Assumptions**

- Daycares in v1 are in Canada and use one timezone each (default `America/Toronto`).
- A booking is for one family and one service.
- Bookings made on the public page require at least 2 hours' notice and can be made up to 60 days ahead.

**Decisions (Nov 7, 2026)**

| Question                            | Decision                                    | Stories | Data model impact                                                                   |
| ----------------------------------- | ------------------------------------------- | ------- | ----------------------------------------------------------------------------------- |
| Can daycares auto-confirm bookings? | Yes, a setting per daycare, off by default  | US-13   | `Organization.autoConfirm` (boolean)                                                |
| Can a parent reschedule?            | Yes, to any free slot of the same service   | US-11   | `Booking.manageTokenHash`; reschedule uses the booking transaction                  |
| Can staff add a booking by hand?    | Yes, same capacity rules, no minimum notice | US-14   | `Booking.source` (PUBLIC, STAFF), `Booking.createdByUserId`, `parentEmail` nullable |

**Open questions**

- [ ] What is the right retention period for parent data? (Recommendation: 6 months after the visit — to confirm.)

---

## 10. Glossary

| Term     | Meaning                                                                         |
| -------- | ------------------------------------------------------------------------------- |
| Tenant   | One daycare and all of its data (`Organization`)                                |
| Slug     | The daycare's URL name, e.g. `garderie-des-lilas`                               |
| Service  | A type of visit, with a duration and a capacity (e.g. "Tour, 30 min, 1 family") |
| Slot     | A bookable start time computed from hours, closures and existing bookings       |
| Capacity | How many families can book the same slot                                        |
| p95      | 95% of requests are faster than this value                                      |
| SLO      | A measurable target the system aims for, e.g. 99.9% uptime                      |
| ADR      | Architecture decision record: a short note explaining one design choice         |
