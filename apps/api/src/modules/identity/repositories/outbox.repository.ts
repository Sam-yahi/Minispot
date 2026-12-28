import type { Prisma } from "../../../generated/identity/client";
import type { IdentityDb } from "../db";

/**
 * Records an event in the same transaction as the change it describes
 * (transactional outbox). In Step 8 a relay publishes these rows to the
 * message broker, so other services learn about new daycares.
 */
export function addOutboxEvent(
  db: IdentityDb,
  event: {
    organizationId: string;
    type: "organization.created";
    aggregateId: string;
    payload: Prisma.InputJsonObject;
  },
) {
  return db.outboxEvent.create({ data: event });
}
