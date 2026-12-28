// Prisma CLI config for the scheduling service.
// Run with: npx prisma migrate dev --config prisma.scheduling.config.ts
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/scheduling/schema.prisma",
  migrations: {
    path: "prisma/scheduling/migrations",
  },
  datasource: {
    // Points at the "scheduling" Postgres schema (…?schema=scheduling), so this service keeps
    // its own _prisma_migrations table and can later move to its own database.
    // Read directly (not with Prisma's env() helper) so `prisma generate`, which needs
    // no database, also works before a .env exists, for example in CI.
    url: process.env.SCHEDULING_DATABASE_URL ?? "",
  },
});
