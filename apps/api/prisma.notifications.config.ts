// Prisma CLI config for the notifications service.
// Run with: npx prisma migrate dev --config prisma.notifications.config.ts
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/notifications/schema.prisma",
  migrations: {
    path: "prisma/notifications/migrations",
  },
  datasource: {
    // Points at the "notifications" Postgres schema (…?schema=notifications), so this service keeps
    // its own _prisma_migrations table and can later move to its own database.
    // Read directly (not with Prisma's env() helper) so `prisma generate`, which needs
    // no database, also works before a .env exists, for example in CI.
    url: process.env.NOTIFICATIONS_DATABASE_URL ?? "",
  },
});
