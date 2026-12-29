import { DateTime } from "luxon";

/**
 * The availability engine: turns opening hours, closures and bookings into the
 * start times a parent can pick.
 *
 * It is a PURE function: everything it needs, including the current time, comes
 * in as an argument, and it only returns a value. No database, no HTTP, no
 * clock. That is what makes the hard cases (daylight saving, the minimum
 * notice) testable in milliseconds.
 *
 * It only says what LOOKS free. Two parents can see the same slot, so the
 * booking transaction still has the final word (ADR-005).
 */

export interface ComputeSlotsInput {
  /** IANA name, e.g. "America/Toronto". */
  timezone: string;
  /** First and last calendar day to compute, inclusive, as "YYYY-MM-DD". */
  from: string;
  to: string;
  now: Date;
  minNoticeMinutes: number;
  /** Bookable until this many calendar days after today, inclusive. */
  horizonDays: number;
  durationMin: number;
  /** Families per slot. */
  capacity: number;
  /** Minutes since midnight on the daycare's wall clock; 0 = Sunday. */
  rules: ReadonlyArray<{ dayOfWeek: number; startMinute: number; endMinute: number }>;
  /** Closed calendar days, as "YYYY-MM-DD". */
  blockedDates: readonly string[];
  /** This service's PENDING and CONFIRMED bookings only: the caller filters. */
  bookings: ReadonlyArray<{ startsAt: Date; endsAt: Date }>;
}

export interface Slot {
  startsAt: Date;
  endsAt: Date;
  /** Families that can still book it (always at least 1). */
  remaining: number;
}

export interface DaySlots {
  date: string;
  /** Tells "Closed on this day" (US-03) apart from an open day that is full. */
  status: "OPEN" | "BLOCKED" | "NO_HOURS";
  slots: Slot[];
}

const MINUTE_MS = 60_000;
const MINUTES_PER_DAY = 1440;

export function computeSlots(input: ComputeSlotsInput): DaySlots[] {
  const { timezone, durationMin, capacity } = input;
  // An endless loop or silently wrong times would be worse than an error.
  if (!(durationMin > 0)) throw new RangeError(`Invalid duration: ${durationMin}`);
  const today = DateTime.fromJSDate(input.now, { zone: timezone });
  if (!today.isValid) throw new RangeError(`Invalid timezone or current time: ${timezone}`);

  const blocked = new Set(input.blockedDates);
  const bookings = input.bookings.map((booking) => ({
    start: booking.startsAt.getTime(),
    end: booking.endsAt.getTime(),
  }));
  const earliestStart = input.now.getTime() + input.minNoticeMinutes * MINUTE_MS;
  const lastDate = today.plus({ days: input.horizonDays }).toISODate();
  const durationMs = durationMin * MINUTE_MS;

  const days: DaySlots[] = [];
  const end = parseDate(input.to);
  for (let day = parseDate(input.from); day <= end; day = day.plus({ days: 1 })) {
    const date = day.toISODate()!;
    const rules = input.rules
      .filter((rule) => rule.dayOfWeek === day.weekday % 7) // Luxon: Sunday = 7
      .sort((a, b) => a.startMinute - b.startMinute);

    if (blocked.has(date) || rules.length === 0) {
      days.push({ date, status: blocked.has(date) ? "BLOCKED" : "NO_HOURS", slots: [] });
      continue;
    }

    const slots: Slot[] = [];
    // "YYYY-MM-DD" strings sort in date order, so they can be compared directly.
    if (date <= lastDate) {
      for (const rule of rules) {
        const opens = wallClockToInstant(day, rule.startMinute, timezone);
        const closes = wallClockToInstant(day, rule.endMinute, timezone);
        // Steps are real elapsed time, so every visit gets its full duration
        // even on the days the clocks change.
        for (let start = opens; start + durationMs <= closes; start += durationMs) {
          if (start < earliestStart) continue;
          // Same rule as the booking transaction: half-open [start, end)
          // ranges, so 10:00–10:30 and 10:30–11:00 touch without overlapping.
          const taken = bookings.filter((b) => b.start < start + durationMs && b.end > start);
          const remaining = capacity - taken.length;
          if (remaining > 0) {
            slots.push({
              startsAt: new Date(start),
              endsAt: new Date(start + durationMs),
              remaining,
            });
          }
        }
      }
    }
    days.push({ date, status: "OPEN", slots });
  }
  return days;
}

/** Calendar days are walked in UTC, where every day has exactly 24 hours. */
function parseDate(date: string): DateTime<true> {
  const parsed = DateTime.fromFormat(date, "yyyy-MM-dd", { zone: "utc" });
  if (!parsed.isValid) throw new RangeError(`Invalid date: ${date}`);
  return parsed;
}

/**
 * "Minute 540 of Nov 1 in Toronto" → a UTC instant in milliseconds.
 *
 * Adding 540 minutes to midnight would be wrong twice a year: on Nov 1, 2026
 * the day has 25 hours, so it would give 8:00 instead of 9:00. We ask for the
 * wall-clock time itself, which leaves two special cases:
 * - The time happens twice (clocks go back): take the first one. Always
 *   choosing the same one also keeps touching intervals from overlapping.
 * - The time doesn't exist (clocks go forward): move to the next one that
 *   does, so 02:30 on Mar 14, 2027 becomes 03:00.
 */
function wallClockToInstant(day: DateTime<true>, minuteOfDay: number, timezone: string): number {
  for (let minute = minuteOfDay; minute <= minuteOfDay + MINUTES_PER_DAY; minute++) {
    const wall = day.plus({ minutes: minute }); // 1440 becomes 00:00 the next day
    const local = wall.setZone(timezone, { keepLocalTime: true });
    // For a time that doesn't exist, Luxon silently answers with another one.
    if (local.hour === wall.hour && local.minute === wall.minute) {
      return Math.min(...local.getPossibleOffsets().map((option) => option.toMillis()));
    }
  }
  throw new RangeError(`No such time on ${day.toISODate()} in ${timezone}`);
}
