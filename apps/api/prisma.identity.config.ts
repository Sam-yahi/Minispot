// Prisma CLI config for the identity service.
// Run with: npx prisma migrate dev --config prisma.identity.config.ts
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/identity/schema.prisma",
  migrations: {
    path: "prisma/identity/migrations",
  },
  datasource: {
    // Points at the "identity" Postgres schema (…?schema=identity), so this service keeps
    // its own _prisma_migrations table and can later move to its own database.
    // Read directly (not with Prisma's env() helper) so `prisma generate`, which needs
    // no database, also works before a .env exists, for example in CI.
    url: process.env.IDENTITY_DATABASE_URL ?? "",
  },
});
