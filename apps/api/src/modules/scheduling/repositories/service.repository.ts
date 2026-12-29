import type { CreateServiceInput, UpdateServiceInput } from "@minispot/shared";
import type { TenantQueries } from "../db";

const fields = {
  id: true,
  name: true,
  description: true,
  durationMin: true,
  capacity: true,
  ageGroup: true,
  archivedAt: true,
} as const;

export function listServices(db: TenantQueries, options: { includeArchived: boolean }) {
  return db.service.findMany({
    where: options.includeArchived ? {} : { archivedAt: null },
    select: fields,
    orderBy: { id: "asc" }, // UUIDv7 ids sort by creation time
  });
}

export function findService(db: TenantQueries, id: string) {
  return db.service.findUnique({ where: { id }, select: fields });
}

export function createService(
  db: TenantQueries,
  organizationId: string,
  input: CreateServiceInput,
) {
  return db.service.create({ data: { ...input, organizationId }, select: fields });
}

export function updateService(
  db: TenantQueries,
  id: string,
  data: UpdateServiceInput | { archivedAt: Date },
) {
  return db.service.update({ where: { id }, data, select: fields });
}

/**
 * Locks the service's row until the transaction ends.
 *
 * FOR UPDATE also makes new bookings of this service wait: inserting a booking
 * takes a shared lock on the service it points to (that is how Postgres
 * protects foreign keys), and the two locks conflict.
 *
 * Prisma adds nothing to raw SQL: we write the schema name and the
 * organizationId filter ourselves.
 */
export async function lockService(
  db: TenantQueries,
  organizationId: string,
  id: string,
): Promise<void> {
  await db.$queryRaw`
    SELECT 1 FROM scheduling."Service"
    WHERE "id" = ${id}::uuid AND "organizationId" = ${organizationId}::uuid
    FOR UPDATE`;
}
