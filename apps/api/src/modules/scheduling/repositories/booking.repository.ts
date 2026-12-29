import type { TenantQueries } from "../db";

/** Bookings that still take up room: not cancelled, and not finished yet. */
export function listUpcomingBookingTimes(db: TenantQueries, serviceId: string, now: Date) {
  return db.booking.findMany({
    where: { serviceId, status: { in: ["PENDING", "CONFIRMED"] }, endsAt: { gt: now } },
    select: { startsAt: true, endsAt: true },
  });
}
