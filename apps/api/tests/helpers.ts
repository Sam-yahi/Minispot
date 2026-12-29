import type { MeResponse } from "@minispot/shared";
import request from "supertest";
import { createApp } from "../src/app";
import { sql } from "./db";

export const app = createApp();

/** A test "browser": keeps cookies between requests, like a real one. */
export const newAgent = () => request.agent(app);

export const PASSWORD = "correct-horse-battery";
let counter = 0;

/** Registers a new owner + daycare and returns a logged-in agent. */
export async function registerOwner(overrides: Partial<Record<string, string>> = {}) {
  counter += 1;
  const agent = newAgent();
  const body = {
    name: `Owner ${counter}`,
    email: `owner${counter}@example.com`,
    password: PASSWORD,
    organizationName: `Garderie Test ${counter}`,
    ...overrides,
  };
  const res = await agent.post("/auth/register").send(body).expect(201);
  const me = res.body as MeResponse;
  return { agent, body, me, organizationId: me.activeOrganization!.id, userId: me.user.id };
}

/** Reads the session cookie value out of a Set-Cookie header. */
export function sessionCookieFrom(res: request.Response): string | undefined {
  const header = res.headers["set-cookie"] as unknown as string[] | undefined;
  const cookie = header?.find((c) => c.startsWith("minispot_session="));
  return cookie?.split(";")[0]?.split("=")[1];
}

/** Logs in a new user who is STAFF (not owner) of an existing daycare. */
export async function addStaff(organizationId: string) {
  const { agent, userId } = await registerOwner();
  await sql(
    `INSERT INTO identity."Membership" ("userId", "organizationId", role) VALUES ($1, $2, 'STAFF')`,
    [userId, organizationId],
  );
  await agent.post("/auth/active-organization").send({ organizationId }).expect(200);
  return { agent, userId };
}
