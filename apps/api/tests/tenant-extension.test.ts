import { beforeEach, describe, expect, it } from "vitest";
import { forTenant, schedulingDb } from "../src/modules/scheduling/db";

// The Prisma extension that adds `organizationId` to every scheduling query.
// These tests call it directly, the way services will in Steps 5 and 6.

const A = "0193f2c4-0000-7000-8000-00000000000a";
const B = "0193f2c4-0000-7000-8000-00000000000b";

async function createService(organizationId: string, name: string) {
  return schedulingDb.service.create({
    data: { organizationId, name, durationMin: 30, capacity: 1 },
  });
}

describe("forTenant() Prisma extension", () => {
  let serviceA: { id: string };
  let serviceB: { id: string };

  beforeEach(async () => {
    serviceA = await createService(A, "Tour A");
    serviceB = await createService(B, "Tour B");
  });

  it("findMany only returns the tenant's rows", async () => {
    const rows = await forTenant(A).service.findMany();
    expect(rows.map((row) => row.name)).toEqual(["Tour A"]);
  });

  it("findUnique by id can't reach another tenant's row", async () => {
    expect(await forTenant(A).service.findUnique({ where: { id: serviceB.id } })).toBeNull();
    expect(await forTenant(A).service.findUnique({ where: { id: serviceA.id } })).not.toBeNull();
  });

  it("an explicit organizationId in the query is overridden by the tenant", async () => {
    const rows = await forTenant(A).service.findMany({ where: { organizationId: B } });
    expect(rows.map((row) => row.name)).toEqual(["Tour A"]);
  });

  it("update on another tenant's row fails as 'not found'", async () => {
    await expect(
      forTenant(A).service.update({ where: { id: serviceB.id }, data: { name: "Hacked" } }),
    ).rejects.toMatchObject({ code: "P2025" });
    const b = await schedulingDb.service.findUnique({ where: { id: serviceB.id } });
    expect(b?.name).toBe("Tour B");
  });

  it("deleteMany without a filter only deletes the tenant's rows", async () => {
    const { count } = await forTenant(A).service.deleteMany();
    expect(count).toBe(1);
    expect(await schedulingDb.service.count()).toBe(1);
  });

  it("create fills in organizationId and refuses another tenant's", async () => {
    const created = await forTenant(A).service.create({
      // organizationId is required by the type, so we pass the tenant's own id…
      data: { organizationId: A, name: "Group visit", durationMin: 45, capacity: 3 },
    });
    expect(created.organizationId).toBe(A);

    // …and passing someone else's is refused before reaching the database.
    await expect(
      forTenant(A).service.create({
        data: { organizationId: B, name: "Sneaky", durationMin: 30, capacity: 1 },
      }),
    ).rejects.toThrow("Cross-tenant write refused");
  });

  it("count and aggregate are scoped too", async () => {
    await createService(A, "Tour A2");
    expect(await forTenant(A).service.count()).toBe(2);
    const { _max } = await forTenant(B).service.aggregate({ _max: { durationMin: true } });
    expect(_max.durationMin).toBe(30);
  });
});
