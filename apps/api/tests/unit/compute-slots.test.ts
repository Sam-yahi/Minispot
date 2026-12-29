import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";
import { computeSlots, type ComputeSlotsInput } from "../../src/modules/scheduling/compute-slots";

// computeSlots() is a pure function, so these tests need no database, no HTTP
// and no fake clock: "now" is just an argument.

const TORONTO = "America/Toronto";
const SUNDAY = 0;
const MONDAY = 1;

const at = (iso: string) => new Date(iso);
const hours = (dayOfWeek: number, start: string, end: string) => ({
  dayOfWeek,
  startMinute: toMinutes(start),
  endMinute: toMinutes(end),
});
function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h! * 60 + m!;
}

/** Monday Dec 7, 2026, open 9:00–12:00, 30-minute tours for one family. */
function input(overrides: Partial<ComputeSlotsInput> = {}): ComputeSlotsInput {
  return {
    timezone: TORONTO,
    from: "2026-12-07",
    to: "2026-12-07",
    now: at("2026-12-01T12:00:00Z"),
    minNoticeMinutes: 120,
    horizonDays: 60,
    durationMin: 30,
    capacity: 1,
    rules: [hours(MONDAY, "09:00", "12:00")],
    blockedDates: [],
    bookings: [],
    ...overrides,
  };
}

const booking = (start: string, end: string) => ({ startsAt: at(start), endsAt: at(end) });

/** Slot start times of the first day, as a parent in that timezone reads them. */
function times(overrides: Partial<ComputeSlotsInput> = {}): string[] {
  const args = input(overrides);
  return computeSlots(args)[0]!.slots.map((slot) =>
    DateTime.fromJSDate(slot.startsAt, { zone: args.timezone }).toFormat("HH:mm"),
  );
}

const MORNING = ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30"];

describe("opening hours", () => {
  it("US-09.1: open 9:00–12:00 with 30-minute tours gives 6 slots, 9:00 to 11:30", () => {
    expect(times()).toEqual(MORNING);
  });

  it("returns real UTC instants (9:00 in Toronto in December is 14:00 UTC)", () => {
    expect(computeSlots(input())[0]!.slots[0]).toEqual({
      startsAt: at("2026-12-07T14:00:00Z"),
      endsAt: at("2026-12-07T14:30:00Z"),
      remaining: 1,
    });
  });

  it.each([
    {
      name: "a visit that would end after closing",
      durationMin: 45,
      end: "11:00",
      want: ["09:00", "09:45"],
    },
    { name: "an interval shorter than the visit", durationMin: 60, end: "09:45", want: [] },
    {
      name: "a visit that fills the interval exactly",
      durationMin: 60,
      end: "10:00",
      want: ["09:00"],
    },
  ])("never offers more than fits: $name", ({ durationMin, end, want }) => {
    expect(times({ durationMin, rules: [hours(MONDAY, "09:00", end)] })).toEqual(want);
  });

  it("US-02.1: restarts after the lunch break, in time order whatever the rules' order", () => {
    const rules = [hours(MONDAY, "13:00", "14:00"), hours(MONDAY, "07:30", "08:30")];
    expect(times({ rules })).toEqual(["07:30", "08:00", "13:00", "13:30"]);
  });

  it("supports closing at midnight (minute 1440)", () => {
    expect(times({ rules: [hours(MONDAY, "23:00", "24:00")] })).toEqual(["23:00", "23:30"]);
  });

  it("returns every day of the range, with the reason a day has no slots", () => {
    const days = computeSlots(
      input({ from: "2026-12-06", to: "2026-12-14", blockedDates: ["2026-12-14"] }),
    );
    expect(days.map((day) => [day.date, day.status, day.slots.length])).toEqual([
      ["2026-12-06", "NO_HOURS", 0],
      ["2026-12-07", "OPEN", 6],
      ["2026-12-08", "NO_HOURS", 0],
      ["2026-12-09", "NO_HOURS", 0],
      ["2026-12-10", "NO_HOURS", 0],
      ["2026-12-11", "NO_HOURS", 0],
      ["2026-12-12", "NO_HOURS", 0],
      ["2026-12-13", "NO_HOURS", 0],
      ["2026-12-14", "BLOCKED", 0],
    ]);
  });
});

describe("existing bookings", () => {
  it("US-09.2: a booked slot is not offered, and its neighbours still are", () => {
    const bookings = [booking("2026-12-07T15:00:00Z", "2026-12-07T15:30:00Z")]; // 10:00–10:30
    expect(times({ bookings })).toEqual(["09:00", "09:30", "10:30", "11:00", "11:30"]);
  });

  it("a booking that overlaps two slots removes both (hours changed after it was made)", () => {
    const bookings = [booking("2026-12-07T15:15:00Z", "2026-12-07T15:45:00Z")]; // 10:15–10:45
    expect(times({ bookings })).toEqual(["09:00", "09:30", "11:00", "11:30"]);
  });

  it.each([
    { booked: 0, remaining: 3 },
    { booked: 2, remaining: 1 },
    { booked: 3, remaining: undefined },
    { booked: 4, remaining: undefined },
  ])("US-04.2: capacity 3 with $booked booked leaves $remaining", ({ booked, remaining }) => {
    const bookings = Array.from({ length: booked }, () =>
      booking("2026-12-07T15:00:00Z", "2026-12-07T15:30:00Z"),
    );
    const { slots } = computeSlots(input({ capacity: 3, bookings }))[0]!;
    const ten = slots.find((slot) => slot.startsAt.getTime() === Date.parse("2026-12-07T15:00Z"));
    expect(ten?.remaining).toBe(remaining);
  });
});

describe("minimum notice and horizon", () => {
  it.each([
    { name: "exactly 2 hours before 10:00", now: "2026-12-07T13:00:00Z", first: "10:00" },
    { name: "one second later", now: "2026-12-07T13:00:01Z", first: "10:30" },
    { name: "after closing", now: "2026-12-07T22:00:00Z", first: undefined },
  ])("minimum notice, $name: first slot is $first", ({ now, first }) => {
    expect(times({ now: at(now) })[0]).toBe(first);
  });

  it.each([
    { name: "the last day of the horizon", horizonDays: 6, count: 6 },
    { name: "one day past the horizon", horizonDays: 5, count: 0 },
  ])("horizon, $name: $count slots", ({ horizonDays, count }) => {
    expect(times({ horizonDays })).toHaveLength(count);
  });

  it("counts the horizon from the daycare's today, not the UTC day", () => {
    // 03:00 UTC on Dec 2 is still Dec 1 in Toronto, so Dec 7 is 6 days away.
    expect(times({ now: at("2026-12-02T03:00:00Z"), horizonDays: 5 })).toEqual([]);
  });
});

describe("daylight-saving days (NFR-09)", () => {
  const autumn = { from: "2026-11-01", to: "2026-11-01", now: at("2026-10-20T12:00:00Z") };
  const spring = { from: "2027-03-14", to: "2027-03-14", now: at("2027-03-01T12:00:00Z") };

  it.each([
    { name: "Oct 31, 2026 (summer time)", date: "2026-10-31", utc: "2026-10-31T13:00:00Z" },
    { name: "Nov 1, 2026 (clocks go back)", date: "2026-11-01", utc: "2026-11-01T14:00:00Z" },
    { name: "Mar 13, 2027 (winter time)", date: "2027-03-13", utc: "2027-03-13T14:00:00Z" },
    { name: "Mar 14, 2027 (clocks go forward)", date: "2027-03-14", utc: "2027-03-14T13:00:00Z" },
  ])("still opens at 9:00 on the wall clock on $name", ({ date, utc }) => {
    const [day] = computeSlots(
      input({
        from: date,
        to: date,
        now: at("2026-10-20T12:00:00Z"),
        horizonDays: 365,
        rules: [hours(SUNDAY, "09:00", "12:00"), hours(6, "09:00", "12:00")],
      }),
    );
    expect(day!.slots[0]!.startsAt).toEqual(at(utc));
    expect(day!.slots).toHaveLength(6);
  });

  it("autumn: 1:00–3:00 lasts 3 real hours, and the repeated hour gives distinct slots", () => {
    const { slots } = computeSlots(
      input({ ...autumn, rules: [hours(SUNDAY, "01:00", "03:00")] }),
    )[0]!;
    expect(slots.map((slot) => slot.startsAt.toISOString().slice(11, 16))).toEqual([
      "05:00", // 1:00 EDT
      "05:30",
      "06:00", // 1:00 again, EST
      "06:30",
      "07:00", // 2:00 EST
      "07:30",
    ]);
  });

  it("autumn: two intervals that touch inside the repeated hour never overlap", () => {
    const rules = [hours(SUNDAY, "00:30", "01:30"), hours(SUNDAY, "01:30", "03:00")];
    const { slots } = computeSlots(input({ ...autumn, rules }))[0]!;
    slots.slice(1).forEach((slot, i) => {
      expect(slot.startsAt.getTime()).toBeGreaterThanOrEqual(slots[i]!.endsAt.getTime());
    });
    expect(slots).toHaveLength(7); // 00:30 to 03:00 is 3.5 real hours
  });

  it.each([
    {
      name: "across the skipped hour",
      start: "01:00",
      end: "04:00",
      want: ["01:00", "01:30", "03:00", "03:30"],
    },
    { name: "opening inside it", start: "02:30", end: "04:00", want: ["03:00", "03:30"] },
    { name: "entirely inside it", start: "02:00", end: "02:45", want: [] },
  ])("spring: never offers a time that doesn't exist, $name", ({ start, end, want }) => {
    expect(times({ ...spring, rules: [hours(SUNDAY, start, end)] })).toEqual(want);
  });

  // Left alone, Luxon picks the first 1:30 in Toronto but the second 2:30 in
  // Paris. We always want the first, wherever the daycare is.
  it.each([
    { timezone: TORONTO, date: "2026-11-01", opens: "01:30", utc: "2026-11-01T05:30:00Z" },
    { timezone: "Europe/Paris", date: "2026-10-25", opens: "02:30", utc: "2026-10-25T00:30:00Z" },
  ])("autumn: opening at a repeated time uses the first one in $timezone", (row) => {
    const { slots } = computeSlots(
      input({
        ...autumn,
        timezone: row.timezone,
        from: row.date,
        to: row.date,
        rules: [hours(SUNDAY, row.opens, "04:00")],
      }),
    )[0]!;
    expect(slots[0]!.startsAt).toEqual(at(row.utc));
  });
});

describe("other timezones and bad input", () => {
  it("uses the daycare's timezone", () => {
    const { slots } = computeSlots(input({ timezone: "America/Vancouver" }))[0]!;
    expect(slots[0]!.startsAt).toEqual(at("2026-12-07T17:00:00Z"));
  });

  it.each([
    { name: "unknown timezone", overrides: { timezone: "Mars/Olympus" } },
    { name: "impossible date", overrides: { from: "2026-02-30" } },
    { name: "zero duration (would loop forever)", overrides: { durationMin: 0 } },
  ])("throws on $name instead of returning wrong slots", ({ overrides }) => {
    expect(() => computeSlots(input(overrides))).toThrow(RangeError);
  });

  it("returns nothing when the range is reversed", () => {
    expect(computeSlots(input({ from: "2026-12-08", to: "2026-12-07" }))).toEqual([]);
  });
});
