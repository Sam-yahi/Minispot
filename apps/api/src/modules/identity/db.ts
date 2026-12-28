import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "../../config/env";
import { splitDatabaseUrl } from "../../lib/database-url";
import { PrismaClient, type Prisma } from "../../generated/identity/client";

// The identity module's own client. It only sees the "identity" Postgres schema.
// No other module imports this file: they ask the identity services instead.
const { connectionString, schema } = splitDatabaseUrl(env.IDENTITY_DATABASE_URL, "identity");

export const identityDb = new PrismaClient({
  adapter: new PrismaPg({ connectionString }, { schema }),
});

/** Either the client itself or a transaction: repositories accept both. */
export type IdentityDb = Prisma.TransactionClient;
