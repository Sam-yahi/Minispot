-- ─────────────────────────────────────────────────────────────────────────────
-- Scheduling: rules Prisma's schema language cannot express.
-- Created with `prisma migrate dev --create-only --config prisma.scheduling.config.ts`
-- and filled in by hand. Prisma applies it like any other migration.
-- ─────────────────────────────────────────────────────────────────────────────

-- btree_gist lets a GiST index compare plain values (uuid, smallint) with "=",
-- which an exclusion constraint needs next to the range overlap operator "&&".
-- Installed in "public" so it can be shared if another schema needs it later.
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

-- ── SchedulingSettings ───────────────────────────────────────────────────────
ALTER TABLE "SchedulingSettings"
  ADD CONSTRAINT "SchedulingSettings_minNotice_check"
    CHECK ("minNoticeMinutes" BETWEEN 0 AND 10080),       -- at most 7 days
  ADD CONSTRAINT "SchedulingSettings_horizon_check"
    CHECK ("horizonDays" BETWEEN 1 AND 365);

-- ── Service ──────────────────────────────────────────────────────────────────
ALTER TABLE "Service"
  ADD CONSTRAINT "Service_name_check"     CHECK (length(btrim("name")) > 0),
  ADD CONSTRAINT "Service_duration_check" CHECK ("durationMin" BETWEEN 5 AND 480),
  ADD CONSTRAINT "Service_capacity_check" CHECK ("capacity" BETWEEN 1 AND 50);

-- ── AvailabilityRule ─────────────────────────────────────────────────────────
ALTER TABLE "AvailabilityRule"
  ADD CONSTRAINT "AvailabilityRule_day_check"   CHECK ("dayOfWeek" BETWEEN 0 AND 6),
  ADD CONSTRAINT "AvailabilityRule_range_check" CHECK ("startMinute" >= 0
                                                   AND "endMinute" <= 1440
                                                   AND "endMinute" > "startMinute"),
  -- US-02: two intervals of the same day can never overlap.
  -- int4range(a, b) is half-open [a, b): 07:30–11:30 and 11:30–13:00 touch but do not overlap.
  ADD CONSTRAINT "AvailabilityRule_no_overlap"
    EXCLUDE USING gist (
      "organizationId" WITH =,
      "dayOfWeek"      WITH =,
      int4range("startMinute", "endMinute") WITH &&
    );

-- ── Booking ──────────────────────────────────────────────────────────────────
ALTER TABLE "Booking"
  ADD CONSTRAINT "Booking_time_check"
    CHECK ("endsAt" > "startsAt"),
  -- endsAt must match the copied duration (subtracting two timestamptz values is immutable).
  ADD CONSTRAINT "Booking_duration_check"
    CHECK ("durationMin" BETWEEN 5 AND 480
       AND EXTRACT(EPOCH FROM ("endsAt" - "startsAt")) = "durationMin" * 60),
  -- Until personal data is erased, we must be able to reach the family.
  ADD CONSTRAINT "Booking_contact_check"
    CHECK ("purgedAt" IS NOT NULL
       OR ("parentName" IS NOT NULL AND ("parentEmail" IS NOT NULL OR "parentPhone" IS NOT NULL))),
  -- The public form requires an email (confirmation + manage link). Staff may enter a phone only.
  ADD CONSTRAINT "Booking_public_email_check"
    CHECK ("source" <> 'PUBLIC' OR "purgedAt" IS NOT NULL OR "parentEmail" IS NOT NULL),
  ADD CONSTRAINT "Booking_email_lowercase_check"
    CHECK ("parentEmail" IS NULL OR "parentEmail" = lower("parentEmail")),
  -- US-14: a booking added by hand records who added it.
  ADD CONSTRAINT "Booking_staff_creator_check"
    CHECK ("source" <> 'STAFF' OR "createdByUserId" IS NOT NULL),
  ADD CONSTRAINT "Booking_cancelled_check"
    CHECK ("status" <> 'CANCELLED' OR "cancelledAt" IS NOT NULL),

  -- NFR-01, the last line of defense against double booking.
  -- Two active, exclusive bookings of the same service can never overlap in time,
  -- even if two API instances race. Postgres raises error 23P01, mapped to HTTP 409.
  -- Bookings for capacity > 1 are not exclusive: the booking transaction counts
  -- them under an advisory lock instead (see docs/03-database.md, section 6).
  ADD CONSTRAINT "Booking_no_double_booking"
    EXCLUDE USING gist (
      "serviceId" WITH =,
      tstzrange("startsAt", "endsAt", '[)') WITH &&
    )
    WHERE ("exclusive" AND "status" IN ('PENDING', 'CONFIRMED'));

-- ── BookingEvent: append-only history ────────────────────────────────────────
CREATE FUNCTION "BookingEvent_forbid_update"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'BookingEvent rows are append-only';
END;
$$;

CREATE TRIGGER "BookingEvent_no_update"
  BEFORE UPDATE ON "BookingEvent"
  FOR EACH ROW EXECUTE FUNCTION "BookingEvent_forbid_update"();
