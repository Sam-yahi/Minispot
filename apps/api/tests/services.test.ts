import { describe, expect, it } from "vitest";
import { sql, withSql } from "./db";
import { addStaff, newAgent, registerOwner } from "./helpers";

const TOUR = { name: "Tour", durationMin: 30, capacity: 1 };
type Agent = ReturnType<typeof newAgent>;

async function createService(agent: Agent, overrides: object = {}): Promise<string> {
  const res = await agent
    .post("/scheduling/services")
    .send({ ...TOUR, ...overrides })
    .expect(201);
  return res.body.id;
}

/** Bookings arrive in Step 6, so tests insert them directly. */
const INSERT_BOOKING = `
  INSERT INTO scheduling."Booking"
    (id, "organizationId", "serviceId", "startsAt", "endsAt", "durationMin", exclusive, status,
     source, "parentName", "parentEmail", "cancelledAt", "updatedAt")
  SELECT gen_random_uuid(), $1, $2, t, t + interval '30 minutes', 30, false,
         $4::scheduling."BookingStatus", 'PUBLIC', 'Parent', 'parent@example.com',
         CASE WHEN $4 = 'CANCELLED' THEN now() END, now()
  FROM (SELECT date_trunc('hour', now()) + $3::interval AS t) AS slot`;

const book = (organizationId: string, serviceId: string, when = "3 days", status = "CONFIRMED") =>
  sql(INSERT_BOOKING, [organizationId, serviceId, when, status]);

describe("services (US-04)", () => {
  it("an owner creates a service and staff can read it", async () => {
    const owner = await registerOwner();
    const res = await owner.agent
      .post("/scheduling/services")
      .send({ ...TOUR, name: "  Tour  ", ageGroup: "TODDLERS" })
      .expect(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      name: "Tour",
      description: null,
      durationMin: 30,
      capacity: 1,
      ageGroup: "TODDLERS",
      archivedAt: null,
    });

    const staff = await addStaff(owner.organizationId);
    const list = await staff.agent.get("/scheduling/services").expect(200);
    expect(list.body).toEqual([res.body]);
    const one = await staff.agent.get(`/scheduling/services/${res.body.id}`).expect(200);
    expect(one.body).toEqual(res.body);
  });

  it("staff can't create, change or archive", async () => {
    const owner = await registerOwner();
    const id = await createService(owner.agent);
    const { agent } = await addStaff(owner.organizationId);

    await agent.post("/scheduling/services").send(TOUR).expect(403);
    await agent.patch(`/scheduling/services/${id}`).send({ name: "Hacked" }).expect(403);
    await agent.post(`/scheduling/services/${id}/archive`).expect(403);

    const list = await owner.agent.get("/scheduling/services").expect(200);
    expect(list.body).toMatchObject([{ name: "Tour", archivedAt: null }]);
  });

  it("explains which fields are invalid", async () => {
    const { agent } = await registerOwner();
    const res = await agent
      .post("/scheduling/services")
      .send({ name: " ", durationMin: 4, capacity: 1.5, ageGroup: "ADULTS" })
      .expect(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual([
      "ageGroup",
      "capacity",
      "durationMin",
      "name",
    ]);
  });

  it("changes only the fields that are sent, and refuses an empty change", async () => {
    const { agent } = await registerOwner();
    const id = await createService(agent, { description: "With the director" });

    const res = await agent
      .patch(`/scheduling/services/${id}`)
      .send({ durationMin: 45 })
      .expect(200);
    expect(res.body).toMatchObject({ ...TOUR, durationMin: 45, description: "With the director" });

    const cleared = await agent
      .patch(`/scheduling/services/${id}`)
      .send({ description: null })
      .expect(200);
    expect(cleared.body.description).toBeNull();

    await agent.patch(`/scheduling/services/${id}`).send({}).expect(400);
  });

  it("US-04.3: archives a service that has future bookings, without touching them", async () => {
    const { agent, organizationId } = await registerOwner();
    const id = await createService(agent);
    await book(organizationId, id);

    const first = await agent.post(`/scheduling/services/${id}/archive`).expect(200);
    expect(first.body.archivedAt).toEqual(expect.any(String));
    const again = await agent.post(`/scheduling/services/${id}/archive`).expect(200);
    expect(again.body.archivedAt).toBe(first.body.archivedAt);

    expect((await agent.get("/scheduling/services")).body).toEqual([]);
    expect((await agent.get("/scheduling/services?includeArchived=true")).body).toHaveLength(1);
    expect(await sql(`SELECT status FROM scheduling."Booking"`)).toEqual([{ status: "CONFIRMED" }]);

    const change = await agent
      .patch(`/scheduling/services/${id}`)
      .send({ name: "New" })
      .expect(409);
    expect(change.body.error.code).toBe("SERVICE_ARCHIVED");
  });
});

describe("lowering capacity (ADR-005)", () => {
  it("is refused below what a future slot already holds, and nothing changes", async () => {
    const { agent, organizationId } = await registerOwner();
    const id = await createService(agent, { capacity: 3 });
    await book(organizationId, id);
    await book(organizationId, id, "3 days", "PENDING");

    const res = await agent
      .patch(`/scheduling/services/${id}`)
      .send({ name: "Renamed", capacity: 1 })
      .expect(409);
    expect(res.body.error.code).toBe("CAPACITY_BELOW_BOOKINGS");
    expect(res.body.error.fields.capacity[0]).toContain("at least 2");

    const after = await agent.get(`/scheduling/services/${id}`).expect(200);
    expect(after.body).toMatchObject({ name: "Tour", capacity: 3 });

    // Exactly what is booked is fine, and so is any other change.
    await agent.patch(`/scheduling/services/${id}`).send({ capacity: 2 }).expect(200);
    await agent.patch(`/scheduling/services/${id}`).send({ name: "Renamed" }).expect(200);
  });

  it("ignores past and cancelled bookings, and bookings at different times", async () => {
    const { agent, organizationId } = await registerOwner();
    const id = await createService(agent, { capacity: 3 });
    await book(organizationId, id, "-3 days");
    await book(organizationId, id, "-3 days");
    await book(organizationId, id, "3 days", "CANCELLED");
    await book(organizationId, id, "3 days");
    await book(organizationId, id, "4 days");

    await agent.patch(`/scheduling/services/${id}`).send({ capacity: 1 }).expect(200);
  });

  it("waits for a booking that is being saved at the same moment, then counts it", async () => {
    const { agent, organizationId } = await registerOwner();
    const id = await createService(agent, { capacity: 2 });
    await book(organizationId, id);

    await withSql(async (parent) => {
      // A second family's booking: inserted, not committed yet.
      await parent.query("BEGIN");
      await parent.query(INSERT_BOOKING, [organizationId, id, "3 days", "CONFIRMED"]);

      let answered = false;
      const patch = agent
        .patch(`/scheduling/services/${id}`)
        .send({ capacity: 1 })
        .then((res) => {
          answered = true;
          return res;
        });
      // Wait until Postgres itself reports the PATCH as blocked by our lock.
      await expect
        .poll(
          () =>
            sql(`SELECT 1 FROM pg_stat_activity
                 WHERE datname = current_database() AND wait_event_type = 'Lock'`),
          { timeout: 4000 },
        )
        .toHaveLength(1);
      expect(answered).toBe(false);

      await parent.query("COMMIT");
      expect((await patch).status).toBe(409);
    });
  });
});

describe("services: tenant isolation (US-06)", () => {
  it("daycare B's service answers 404, exactly like one that doesn't exist", async () => {
    const a = await registerOwner();
    const b = await registerOwner();
    const id = await createService(b.agent, { name: "Secret tour" });

    for (const target of [id, crypto.randomUUID(), "not-a-uuid"]) {
      const url = `/scheduling/services/${target}`;
      const answers = [
        await a.agent.get(url),
        await a.agent.patch(url).send({ name: "Hacked", capacity: 1 }),
        await a.agent.post(`${url}/archive`),
      ];
      for (const res of answers) {
        expect(res.status).toBe(404);
        expect(res.body).toEqual({ error: { code: "NOT_FOUND", message: "Service not found." } });
      }
    }

    expect((await a.agent.get("/scheduling/services?includeArchived=true")).body).toEqual([]);
    const mine = await b.agent.get(`/scheduling/services/${id}`).expect(200);
    expect(mine.body).toMatchObject({ name: "Secret tour", archivedAt: null });
  });

  it("an organizationId in the body is ignored", async () => {
    const a = await registerOwner();
    const b = await registerOwner();
    await createService(a.agent, { organizationId: b.organizationId });
    expect((await a.agent.get("/scheduling/services")).body).toHaveLength(1);
    expect((await b.agent.get("/scheduling/services")).body).toEqual([]);
  });

  it("needs a session", async () => {
    await newAgent().get("/scheduling/services").expect(401);
  });
});
