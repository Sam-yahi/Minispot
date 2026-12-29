import { describe, expect, it } from "vitest";
import { peakOverlap } from "../../src/modules/scheduling/peak-overlap";

const visit = (start: string, end: string) => ({
  startsAt: new Date(`2026-12-07T${start}:00Z`),
  endsAt: new Date(`2026-12-07T${end}:00Z`),
});

describe("peakOverlap()", () => {
  it.each([
    { name: "no bookings", bookings: [], peak: 0 },
    {
      name: "two visits that touch",
      bookings: [visit("10:00", "10:30"), visit("10:30", "11:00")],
      peak: 1,
    },
    {
      name: "two at the same time",
      bookings: [visit("10:00", "10:30"), visit("10:00", "10:30")],
      peak: 2,
    },
    {
      name: "a long visit over two short ones that don't meet",
      bookings: [visit("10:00", "11:00"), visit("10:00", "10:30"), visit("10:30", "11:00")],
      peak: 2,
    },
    {
      name: "the busiest moment, not the total",
      bookings: [visit("13:00", "13:30"), visit("10:00", "10:30"), visit("10:15", "10:45")],
      peak: 2,
    },
  ])("$name: $peak", ({ bookings, peak }) => {
    expect(peakOverlap(bookings)).toBe(peak);
  });
});
