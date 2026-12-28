import { describe, expect, it } from "vitest";
import { sha256Hex } from "../src/lib/crypto";
import { sql } from "./db";
import { PASSWORD, newAgent, registerOwner, sessionCookieFrom } from "./helpers";

describe("POST /auth/register (US-01)", () => {
  it("creates the user, the daycare and the OWNER membership, and logs in", async () => {
    const agent = newAgent();
    const res = await agent
      .post("/auth/register")
      .send({
        name: "Nadia",
        email: "  Nadia@Example.com ",
        password: PASSWORD,
        organizationName: "Garderie des Lilas",
      })
      .expect(201);

    expect(res.body.user).toMatchObject({ name: "Nadia", email: "nadia@example.com" });
    expect(res.body.activeOrganization).toMatchObject({
      name: "Garderie des Lilas",
      slug: "garderie-des-lilas",
      role: "OWNER",
      locale: "fr",
    });

    const cookie = (res.headers["set-cookie"] as unknown as string[])[0]!;
    expect(cookie).toMatch(/^minispot_session=[A-Za-z0-9_-]{43};/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");

    // The new session works right away.
    await agent.get("/auth/me").expect(200);

    const [user] = await sql(`SELECT "passwordHash" FROM identity."User"`);
    expect(String(user!.passwordHash)).toMatch(/^\$argon2id\$/);
    expect(String(user!.passwordHash)).not.toContain(PASSWORD);
  });

  it("records organization.created in the outbox, in the same transaction", async () => {
    const { organizationId } = await registerOwner();
    const events = await sql(`SELECT type, "aggregateId" FROM identity."OutboxEvent"`);
    expect(events).toEqual([{ type: "organization.created", aggregateId: organizationId }]);
  });

  it("adds -2 when the slug is already taken, and removes accents", async () => {
    const first = await registerOwner({ organizationName: "Les Petits Érables" });
    const second = await registerOwner({ organizationName: "Les petits érables!" });
    expect(first.me.activeOrganization?.slug).toBe("les-petits-erables");
    expect(second.me.activeOrganization?.slug).toBe("les-petits-erables-2");
  });

  it("refuses an email that already exists, with a generic message", async () => {
    await registerOwner({ email: "sam@example.com" });
    const res = await newAgent()
      .post("/auth/register")
      .send({
        name: "Other",
        email: "SAM@example.com",
        password: PASSWORD,
        organizationName: "Autre",
      })
      .expect(400);

    expect(res.body.error.code).toBe("REGISTRATION_FAILED");
    const [{ count }] = (await sql(`SELECT count(*)::int AS count FROM identity."User"`)) as [
      { count: number },
    ];
    expect(count).toBe(1);
    // Nothing half-created: still only one daycare.
    const orgs = await sql(`SELECT id FROM identity."Organization"`);
    expect(orgs).toHaveLength(1);
  });

  it("handles two sign-ups racing for the same email or the same daycare name", async () => {
    const send = (email: string) =>
      newAgent()
        .post("/auth/register")
        .send({ name: "Racer", email, password: PASSWORD, organizationName: "Garderie Rapide" });

    // Same email at the same moment: exactly one account.
    const sameEmail = await Promise.all([send("race@example.com"), send("race@example.com")]);
    expect(sameEmail.map((r) => r.status).sort()).toEqual([201, 400]);

    // Same daycare name at the same moment: both succeed with different slugs.
    const sameName = await Promise.all([1, 2, 3, 4].map((i) => send(`racer${i}@example.com`)));
    expect(sameName.every((r) => r.status === 201)).toBe(true);
    const slugs = sameName.map((r) => r.body.activeOrganization.slug);
    expect(new Set(slugs).size).toBe(4);
  });

  it("returns field errors for invalid input", async () => {
    const res = await newAgent()
      .post("/auth/register")
      .send({ name: "", email: "not-an-email", password: "short", organizationName: "G" })
      .expect(400);

    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(res.body.error.fields).sort()).toEqual([
      "email",
      "name",
      "organizationName",
      "password",
    ]);
  });
});

describe("POST /auth/login", () => {
  it("logs in with the right password and returns the active daycare", async () => {
    const { body, organizationId } = await registerOwner();
    const agent = newAgent();
    const res = await agent
      .post("/auth/login")
      .send({ email: body.email.toUpperCase(), password: PASSWORD })
      .expect(200);

    expect(res.body.activeOrganization.id).toBe(organizationId);
    expect(sessionCookieFrom(res)).toBeDefined();
    await agent.get("/auth/me").expect(200);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const { body } = await registerOwner();
    const wrongPassword = await newAgent()
      .post("/auth/login")
      .send({ email: body.email, password: "wrong-password-123" })
      .expect(401);
    const unknownEmail = await newAgent()
      .post("/auth/login")
      .send({ email: "nobody@example.com", password: "wrong-password-123" })
      .expect(401);

    expect(wrongPassword.body).toEqual(unknownEmail.body);
    expect(wrongPassword.body.error.code).toBe("INVALID_CREDENTIALS");
  });
});

describe("sessions", () => {
  it("stores only the SHA-256 hash of the cookie value", async () => {
    const agent = newAgent();
    const res = await agent.post("/auth/register").send({
      name: "A",
      email: "a@example.com",
      password: PASSWORD,
      organizationName: "Garderie A",
    });
    const token = sessionCookieFrom(res)!;

    const sessions = await sql<{ tokenHash: string }>(`SELECT "tokenHash" FROM identity."Session"`);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.tokenHash).toBe(sha256Hex(token));
    expect(sessions[0]!.tokenHash).not.toBe(token);
  });

  it("logout deletes the session and clears the cookie", async () => {
    const { agent } = await registerOwner();
    const res = await agent.post("/auth/logout").expect(204);
    expect(String(res.headers["set-cookie"])).toMatch(
      /minispot_session=;.*Expires=Thu, 01 Jan 1970/,
    );

    await agent.get("/auth/me").expect(401);
    expect(await sql(`SELECT id FROM identity."Session"`)).toHaveLength(0);
  });

  it("rejects an expired session and deletes it", async () => {
    const { agent } = await registerOwner();
    await sql(
      `UPDATE identity."Session"
       SET "createdAt" = now() - interval '31 days', "expiresAt" = now() - interval '1 second'`,
    );

    const res = await agent.get("/auth/me").expect(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
    expect(await sql(`SELECT id FROM identity."Session"`)).toHaveLength(0);
  });

  it("extends a session that is used when less than half its lifetime is left", async () => {
    const { agent } = await registerOwner();
    await sql(`UPDATE identity."Session" SET "expiresAt" = now() + interval '2 days'`);

    const res = await agent.get("/auth/me").expect(200);
    expect(sessionCookieFrom(res)).toBeDefined(); // cookie re-sent with the new expiry

    const [session] = await sql<{ days: number }>(
      `SELECT extract(epoch FROM "expiresAt" - now()) / 86400 AS days FROM identity."Session"`,
    );
    expect(Number(session!.days)).toBeGreaterThan(29);
  });

  it("ignores a forged cookie", async () => {
    const res = await newAgent()
      .get("/auth/me")
      .set("Cookie", "minispot_session=" + "A".repeat(43))
      .expect(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
  });
});

describe("CSRF origin check", () => {
  it("refuses a state-changing request from another site", async () => {
    const { body } = await registerOwner();
    const res = await newAgent()
      .post("/auth/login")
      .set("Origin", "https://evil.example")
      .send({ email: body.email, password: PASSWORD })
      .expect(403);
    expect(res.body.error.code).toBe("FORBIDDEN_ORIGIN");
  });

  it("accepts the web app's own origin", async () => {
    const { body } = await registerOwner();
    await newAgent()
      .post("/auth/login")
      .set("Origin", "http://localhost:5173")
      .send({ email: body.email, password: PASSWORD })
      .expect(200);
  });
});

describe("errors", () => {
  it("answers malformed JSON with a 400, not a crash", async () => {
    const res = await newAgent()
      .post("/auth/login")
      .set("Content-Type", "application/json")
      .send("{not json")
      .expect(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
  });

  it("answers unknown routes with a JSON 404", async () => {
    const res = await newAgent().get("/nope").expect(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });
});
