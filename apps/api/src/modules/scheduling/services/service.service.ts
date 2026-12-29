import type { CreateServiceInput, ServiceDto, UpdateServiceInput } from "@minispot/shared";
import { AppError, notFound } from "../../../lib/app-error";
import type { TenantSchedulingDb } from "../db";
import { peakOverlap } from "../peak-overlap";
import { listUpcomingBookingTimes } from "../repositories/booking.repository";
import * as services from "../repositories/service.repository";

// "Service" here is what a daycare offers (a 30-minute tour), not a code layer.

type ServiceRow = NonNullable<Awaited<ReturnType<typeof services.findService>>>;

function toDto(row: ServiceRow): ServiceDto {
  return { ...row, archivedAt: row.archivedAt?.toISOString() ?? null };
}

export async function listServices(
  db: TenantSchedulingDb,
  options: { includeArchived: boolean },
): Promise<ServiceDto[]> {
  return (await services.listServices(db, options)).map(toDto);
}

export async function getService(db: TenantSchedulingDb, id: string): Promise<ServiceDto> {
  const service = await services.findService(db, id);
  if (!service) throw notFound("Service");
  return toDto(service);
}

export async function createService(
  db: TenantSchedulingDb,
  organizationId: string,
  input: CreateServiceInput,
): Promise<ServiceDto> {
  return toDto(await services.createService(db, organizationId, input));
}

/**
 * Changes apply to new bookings: existing ones keep the duration they were
 * made with. Capacity can't go below what is already booked (ADR-005).
 *
 * The row is locked first, then read and counted. Without the lock, a booking
 * saved between the count and the update would be missed.
 */
export async function updateService(
  db: TenantSchedulingDb,
  organizationId: string,
  id: string,
  changes: UpdateServiceInput,
): Promise<ServiceDto> {
  return db.$transaction(async (tx) => {
    await services.lockService(tx, organizationId, id);
    const service = await services.findService(tx, id);
    if (!service) throw notFound("Service");
    if (service.archivedAt) {
      throw new AppError(409, "SERVICE_ARCHIVED", "An archived service can't be changed.");
    }

    if (changes.capacity !== undefined && changes.capacity < service.capacity) {
      const booked = peakOverlap(await listUpcomingBookingTimes(tx, id, new Date()));
      if (booked > changes.capacity) {
        const message = `Up to ${booked} families are already booked at the same time. Move or cancel bookings first, or keep a capacity of at least ${booked}.`;
        throw new AppError(409, "CAPACITY_BELOW_BOOKINGS", message, { capacity: [message] });
      }
    }

    return toDto(await services.updateService(tx, id, changes));
  });
}

/**
 * US-04.3: services are archived, never deleted, so past bookings keep
 * pointing to a real service. Existing bookings are not touched. Archiving
 * twice is harmless and keeps the first date.
 */
export async function archiveService(
  db: TenantSchedulingDb,
  organizationId: string,
  id: string,
): Promise<ServiceDto> {
  return db.$transaction(async (tx) => {
    await services.lockService(tx, organizationId, id);
    const service = await services.findService(tx, id);
    if (!service) throw notFound("Service");
    if (service.archivedAt) return toDto(service);
    return toDto(await services.updateService(tx, id, { archivedAt: new Date() }));
  });
}
