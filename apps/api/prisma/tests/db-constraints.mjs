// Database rule tests: run against a FRESH, migrated database (it inserts demo rows).
//   TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/minispot_test node prisma/tests/db-constraints.mjs
// Each check expects a specific Postgres error code: 23P01 exclusion, 23503 foreign key,
// 23505 unique, 23514 check, P0001 raised by a trigger. In Step 6 these become Vitest tests.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const pg = require("pg");
// Base URL without ?schema= — the test sets search_path itself.
const url =
  process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/minispot";
const pool = new pg.Pool({
  connectionString: url,
  max: 30,
  options: "-c search_path=scheduling,identity",
});
const q = (t, v) => pool.query(t, v);
let pass = 0,
  fail = 0;
async function expect(name, fn, code) {
  try {
    await fn();
    if (code) {
      fail++;
      console.log("FAIL", name, "— expected error", code);
    } else {
      pass++;
      console.log("ok  ", name);
    }
  } catch (e) {
    if (code && (e.code === code || (code === "raise" && e.code === "P0001"))) {
      pass++;
      console.log("ok  ", name, `(${e.code})`);
    } else {
      fail++;
      console.log("FAIL", name, e.code, e.message);
    }
  }
}
const uuid = async () => (await q("select gen_random_uuid() id")).rows[0].id;
const A = await uuid(),
  B = await uuid(),
  staff = await uuid();
// services
const svc = async (org, cap, dur = 30) =>
  (
    await q(
      `insert into "Service"(id,"organizationId",name,"durationMin",capacity,"updatedAt") values (gen_random_uuid(),$1,'Tour',$2,$3,now()) returning id`,
      [org, dur, cap],
    )
  ).rows[0].id;
const sA = await svc(A, 1),
  sA3 = await svc(A, 3),
  sB = await svc(B, 1);
const book = (org, service, start, mins = 30, o = {}) =>
  q(
    `insert into "Booking"(id,"organizationId","serviceId","startsAt","endsAt","durationMin",exclusive,status,source,"parentName","parentEmail","parentPhone","createdByUserId","cancelledAt","updatedAt")
   values (gen_random_uuid(),$1,$2,$3::timestamptz,$3::timestamptz + make_interval(mins => $4),$5,$6,$7,$8,$9,$10,$11,$12,$13,now()) returning id`,
    [
      org,
      service,
      start,
      o.endMins ?? mins,
      mins,
      o.exclusive ?? true,
      o.status ?? "PENDING",
      o.source ?? "PUBLIC",
      o.name === undefined ? "Amira" : o.name,
      o.email === undefined ? "amira@example.com" : o.email,
      o.phone ?? null,
      o.creator ?? null,
      o.status === "CANCELLED" ? new Date() : null,
    ],
  );

console.log("\n— Double booking (exclusion constraint)");
await expect("first booking 10:00–10:30", () => book(A, sA, "2027-01-12 10:00-05"));
await expect("overlapping 10:15 is refused", () => book(A, sA, "2027-01-12 10:15-05"), "23P01");
await expect("touching 10:30–11:00 is allowed", () => book(A, sA, "2027-01-12 10:30-05"));
await expect("cancelled booking does not block the slot", async () => {
  await book(A, sA, "2027-01-12 14:00-05", 30, { status: "CANCELLED" });
  await book(A, sA, "2027-01-12 14:00-05");
});
await expect("capacity-3 (non-exclusive) bookings may overlap", async () => {
  for (let i = 0; i < 3; i++) await book(A, sA3, "2027-01-12 10:00-05", 30, { exclusive: false });
});

console.log("\n— Tenant isolation (composite foreign key)");
await expect(
  "booking of daycare A pointing to a service of daycare B is refused",
  () => book(A, sB, "2027-01-12 10:00-05"),
  "23503",
);

console.log("\n— Booking CHECK constraints");
await expect(
  "endsAt must match durationMin",
  () => book(A, sA, "2027-01-13 09:00-05", 30, { endMins: 45 }),
  "23514",
);
await expect(
  "public booking without email is refused",
  () => book(A, sA, "2027-01-13 09:00-05", 30, { email: null, phone: "514-555-0101" }),
  "23514",
);
await expect("staff booking with phone only is allowed", () =>
  book(A, sA, "2027-01-13 09:00-05", 30, {
    source: "STAFF",
    creator: staff,
    email: null,
    phone: "514-555-0101",
    status: "CONFIRMED",
  }),
);
await expect(
  "staff booking without creator is refused",
  () => book(A, sA, "2027-01-13 11:00-05", 30, { source: "STAFF" }),
  "23514",
);
await expect(
  "uppercase parent email is refused",
  () => book(A, sA, "2027-01-13 13:00-05", 30, { email: "Amira@Example.com" }),
  "23514",
);
await expect(
  "no contact info and not purged is refused",
  () =>
    book(A, sA, "2027-01-13 15:00-05", 30, {
      source: "STAFF",
      creator: staff,
      email: null,
      name: null,
    }),
  "23514",
);

console.log("\n— Opening hours");
const rule = (org, d, s, e) =>
  q(
    `insert into "AvailabilityRule"(id,"organizationId","dayOfWeek","startMinute","endMinute") values (gen_random_uuid(),$1,$2,$3,$4)`,
    [org, d, s, e],
  );
await expect("Monday 07:30–11:30", () => rule(A, 1, 450, 690));
await expect("Monday 13:00–17:00", () => rule(A, 1, 780, 1020));
await expect("Monday 11:00–12:00 overlaps and is refused", () => rule(A, 1, 660, 720), "23P01");
await expect("Monday 11:30–13:00 touches and is allowed", () => rule(A, 1, 690, 780));
await expect("another daycare can use the same hours", () => rule(B, 1, 450, 690));
await expect("end before start is refused", () => rule(A, 2, 600, 540), "23514");

console.log("\n— History is append-only");
const bid = (await book(A, sA, "2027-01-14 10:00-05")).rows[0].id;
await q(
  `insert into "BookingEvent"(id,"organizationId","bookingId",action,"actorType","toStatus") values (gen_random_uuid(),$1,$2,'CREATED','PARENT','PENDING')`,
  [A, bid],
);
await expect(
  "updating a BookingEvent is refused",
  () => q(`update "BookingEvent" set action='CANCELLED'`),
  "raise",
);

console.log("\n— Identity");
const org = (slug) =>
  q(
    `insert into "Organization"(id,name,slug,"updatedAt") values (gen_random_uuid(),'Garderie',$1,now()) returning id`,
    [slug],
  );
const user = (email) =>
  q(
    `insert into "User"(id,email,"passwordHash",name,"updatedAt") values (gen_random_uuid(),$1,'x','Sam',now()) returning id`,
    [email],
  );
await expect('slug "garderie-des-lilas" is accepted', () => org("garderie-des-lilas"));
await expect('slug "Garderie Lilas!" is refused', () => org("Garderie Lilas!"), "23514");
await expect("uppercase account email is refused", () => user("Sam@Mail.com"), "23514");
const o = (await org("garderie-du-parc")).rows[0].id,
  u = (await user("sam@mail.com")).rows[0].id;
const invite = (accepted) =>
  q(
    `insert into "Invitation"(id,"organizationId",email,"tokenHash","invitedByUserId","expiresAt","acceptedAt") values (gen_random_uuid(),$1,'lea@mail.com',md5(random()::text)||md5(random()::text),$2,now()+interval '7 days',$3)`,
    [o, u, accepted],
  );
await expect("first open invitation", () => invite(null));
await expect("second open invitation for the same email is refused", () => invite(null), "23505");
await expect("an accepted invitation does not count", () => invite(new Date()));

console.log("\n— Concurrency: 20 parents click the same capacity-1 slot at once");
{
  const results = await Promise.allSettled(
    Array.from({ length: 20 }, () => book(A, sA, "2027-02-01 09:00-05")),
  );
  const ok = results.filter((r) => r.status === "fulfilled").length;
  const codes = [
    ...new Set(results.filter((r) => r.status === "rejected").map((r) => r.reason.code)),
  ];
  if (ok === 1) {
    pass++;
    console.log("ok   exactly 1 succeeded, others got", codes.join(","));
  } else {
    fail++;
    console.log("FAIL", ok, "succeeded");
  }
}

console.log(
  "\n— Concurrency: 20 parents, capacity-3 slot, advisory lock + count (the app-level rule)",
);
{
  const attempt = async () => {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query(`select pg_advisory_xact_lock(hashtextextended($1 || '|' || $2, 0))`, [
        sA3,
        "2027-02-01 09:00-05",
      ]);
      const { rows } = await c.query(
        `select count(*)::int n from "Booking" where "serviceId"=$1 and status in ('PENDING','CONFIRMED')
                                      and tstzrange("startsAt","endsAt",'[)') && tstzrange($2::timestamptz, $2::timestamptz + interval '30 minutes','[)')`,
        [sA3, "2027-02-01 09:00-05"],
      );
      if (rows[0].n >= 3) {
        await c.query("rollback");
        return false;
      }
      await c.query(
        `insert into "Booking"(id,"organizationId","serviceId","startsAt","endsAt","durationMin",exclusive,status,source,"parentName","parentEmail","updatedAt")
                     values (gen_random_uuid(),$1,$2,$3::timestamptz,$3::timestamptz+interval '30 minutes',30,false,'PENDING','PUBLIC','Léa','lea@example.com',now())`,
        [A, sA3, "2027-02-01 09:00-05"],
      );
      await c.query("commit");
      return true;
    } finally {
      c.release();
    }
  };
  const res = await Promise.all(Array.from({ length: 20 }, attempt));
  const ok = res.filter(Boolean).length;
  if (ok === 3) {
    pass++;
    console.log("ok   exactly 3 succeeded");
  } else {
    fail++;
    console.log("FAIL", ok, "succeeded");
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
await pool.end();
process.exit(fail ? 1 : 0);
