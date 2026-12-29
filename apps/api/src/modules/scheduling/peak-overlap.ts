/**
 * The largest number of bookings happening at the same moment.
 *
 * Sweep line: turn each booking into "+1 at its start, -1 at its end", sort
 * those moments, and keep a running total. At the same instant, ends come
 * before starts, so 10:00–10:30 and 10:30–11:00 never count as two.
 */
export function peakOverlap(bookings: ReadonlyArray<{ startsAt: Date; endsAt: Date }>): number {
  const moments = bookings
    .flatMap(({ startsAt, endsAt }) => [
      { time: startsAt.getTime(), change: 1 },
      { time: endsAt.getTime(), change: -1 },
    ])
    .sort((a, b) => a.time - b.time || a.change - b.change);

  let current = 0;
  let peak = 0;
  for (const { change } of moments) {
    current += change;
    peak = Math.max(peak, current);
  }
  return peak;
}
