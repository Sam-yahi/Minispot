import { describe, expect, it } from "vitest";
import { sql } from "./db";
import { newAgent, registerOwner } from "./helpers";

// US-06 / NFR-02: one daycare must never see or change another daycare's data.
// Every cross-tenant request answers exactly like a request for something that
// doesn't exist (404), so an outsider can't even learn that it exists.

describe("tenant isolation", () => {
  it("owner A can read daycare A", async () => {
    const a = await registerOwner({ organizationName: "Garderie A" });
    const res = await a.agent.get(`/organizations/${a.organizationId}`).expect(200);
    expect(res.body).toMatchObject({ id: a.organizationId, role: "OWNER" });
  });

  it("owner A asking for daycare B gets the same 404 as for an id that doesn't exist", async () => {
    const a = await registerOwner({ organizationName: "Garderie A" });
    const b = await registerOwner({ organizationName: "Garderie B" });

    const other = await a.agent.get(`/organizations/${b.organizationId}`).expect(404);
    const missing = await a.agent.get(`/organizations/${crypto.randomUUID()}`).expect(404);
    const malformed = await a.agent.get(`/organizations/not-a-uuid`).expect(404);

    expect(other.body).toEqual(missing.body);
    expect(malformed.body).toEqual(missing.body);
    expect(JSON.stringify(other.body)).not.toContain("Garderie B");
  });

  it("owner A can't switch the session into daycare B", async () => {
    const a = await registerOwner();
    const b = await registerOwner();

    await a.agent
      .post("/auth/active-organization")
      .send({ organizationId: b.organizationId })
      .expect(404);

    const me = await a.agent.get("/auth/me").expect(200);
    expect(me.body.activeOrganization.id).toBe(a.organizationId);
  });

  it("tenant-scoped routes only ever return the session's own daycare", async () => {
    const a = await registerOwner();
    const b = await registerOwner();

    const settingsA = await a.agent.get("/scheduling/settings").expect(200);
    const settingsB = await b.agent.get("/scheduling/settings").expect(200);

    expect(settingsA.body.organizationId).toBe(a.organizationId);
    expect(settingsB.body.organizationId).toBe(b.organizationId);
    expect(settingsA.body).toMatchObject({ autoConfirm: false, timezone: "America/Toronto" });
  });

  it("the tenant comes from the session, never from the request", async () => {
    const a = await registerOwner();
    const b = await registerOwner();

    // Trying to smuggle daycare B in through a query string or a header changes nothing.
    const res = await a.agent
      .get(`/scheduling/settings?organizationId=${b.organizationId}`)
      .set("X-Organization-Id", b.organizationId)
      .expect(200);
    expect(res.body.organizationId).toBe(a.organizationId);
  });

  it("removing a membership takes effect on the very next request", async () => {
    const a = await registerOwner();
    await a.agent.get("/scheduling/settings").expect(200);

    await sql(`DELETE FROM identity."Membership" WHERE "organizationId" = $1`, [a.organizationId]);

    const res = await a.agent.get("/scheduling/settings").expect(403);
    expect(res.body.error.code).toBe("NO_ACTIVE_ORGANIZATION");
  });

  it("a suspended daycare is closed to its own members", async () => {
    const a = await registerOwner();
    await sql(`UPDATE identity."Organization" SET status = 'SUSPENDED' WHERE id = $1`, [
      a.organizationId,
    ]);

    await a.agent.get("/scheduling/settings").expect(403);
    await a.agent.get(`/organizations/${a.organizationId}`).expect(404);
  });

  it("someone with two memberships can switch between their daycares", async () => {
    const a = await registerOwner();
    const b = await registerOwner();
    // Make owner A also STAFF at daycare B.
    await sql(
      `INSERT INTO identity."Membership" ("userId", "organizationId", role) VALUES ($1, $2, 'STAFF')`,
      [a.userId, b.organizationId],
    );

    const switched = await a.agent
      .post("/auth/active-organization")
      .send({ organizationId: b.organizationId })
      .expect(200);
    expect(switched.body.activeOrganization).toMatchObject({ id: b.organizationId, role: "STAFF" });
    expect(switched.body.memberships).toHaveLength(2);

    const settings = await a.agent.get("/scheduling/settings").expect(200);
    expect(settings.body.organizationId).toBe(b.organizationId);
  });

  it("protected routes need a session", async () => {
    await newAgent().get("/auth/me").expect(401);
    await newAgent().get("/scheduling/settings").expect(401);
    await newAgent().get(`/organizations/${crypto.randomUUID()}`).expect(401);
  });
});
