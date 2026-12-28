-- ─────────────────────────────────────────────────────────────────────────────
-- Notifications: rules Prisma's schema language cannot express.
-- Created with `prisma migrate dev --create-only --config prisma.notifications.config.ts`.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE "EmailMessage"
  ADD CONSTRAINT "EmailMessage_scheduled_check" CHECK ("status" <> 'SCHEDULED' OR "scheduledFor" IS NOT NULL),
  ADD CONSTRAINT "EmailMessage_sent_check"      CHECK ("status" <> 'SENT' OR "sentAt" IS NOT NULL),
  ADD CONSTRAINT "EmailMessage_recipient_check" CHECK ("purgedAt" IS NOT NULL OR "recipientEmail" IS NOT NULL);
