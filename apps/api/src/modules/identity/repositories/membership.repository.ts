import type { Role } from "../../../generated/identity/client";
import type { IdentityDb } from "../db";

const withOrganization = {
  organization: { select: { id: true, name: true, slug: true, locale: true, status: true } },
} as const;

export function createMembership(
  db: IdentityDb,
  data: { userId: string; organizationId: string; role: Role },
) {
  return db.membership.create({ data });
}

/** The membership of one user in one daycare, or null. This is the tenant check. */
export function findMembership(db: IdentityDb, userId: string, organizationId: string) {
  return db.membership.findUnique({
    where: { userId_organizationId: { userId, organizationId } },
    include: withOrganization,
  });
}

export function listMembershipsForUser(db: IdentityDb, userId: string) {
  return db.membership.findMany({
    where: { userId },
    include: withOrganization,
    orderBy: { createdAt: "asc" },
  });
}
