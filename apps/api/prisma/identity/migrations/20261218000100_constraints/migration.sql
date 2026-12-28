-- ─────────────────────────────────────────────────────────────────────────────
-- Identity: rules Prisma's schema language cannot express.
-- Created with `prisma migrate dev --create-only --config prisma.identity.config.ts`.
-- ─────────────────────────────────────────────────────────────────────────────

-- Emails are normalized to lowercase by the API; the database refuses anything else,
-- so "Sam@Mail.com" and "sam@mail.com" can never become two accounts.
ALTER TABLE "User"
  ADD CONSTRAINT "User_email_check" CHECK ("email" = lower("email") AND "email" LIKE '%_@_%'),
  ADD CONSTRAINT "User_name_check"  CHECK (length(btrim("name")) > 0);

-- Slugs: lowercase letters, digits and single hyphens, 3–60 characters.
-- Reserved words (login, api, admin…) are refused by the API, not here.
ALTER TABLE "Organization"
  ADD CONSTRAINT "Organization_slug_check"
    CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length("slug") BETWEEN 3 AND 60),
  ADD CONSTRAINT "Organization_name_check" CHECK (length(btrim("name")) > 0);

ALTER TABLE "Session"
  ADD CONSTRAINT "Session_expiry_check" CHECK ("expiresAt" > "createdAt");

ALTER TABLE "Invitation"
  ADD CONSTRAINT "Invitation_email_check" CHECK ("email" = lower("email"));
