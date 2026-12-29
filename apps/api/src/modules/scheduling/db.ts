import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "../../config/env";
import { splitDatabaseUrl } from "../../lib/database-url";
import { PrismaClient } from "../../generated/scheduling/client";

const { connectionString, schema } = splitDatabaseUrl(env.SCHEDULING_DATABASE_URL, "scheduling");

/**
 * Unscoped client: sees every daycare. Only for code that must cross tenants on
 * purpose (seed, nightly jobs, the public page resolving a slug). Request
 * handlers use `forTenant()` instead.
 */
export const schedulingDb = new PrismaClient({
  adapter: new PrismaPg({ connectionString }, { schema }),
});

/** Every scheduling model that belongs to one daycare. */
const TENANT_MODELS = new Set<string>([
  "SchedulingSettings",
  "Service",
  "AvailabilityRule",
  "BlockedDate",
  "Booking",
  "BookingEvent",
  "OutboxEvent",
]);

type Data = Record<string, unknown>;

function withOrganization(data: unknown, organizationId: string): Data {
  const row = (data ?? {}) as Data;
  if (row.organizationId !== undefined && row.organizationId !== organizationId) {
    throw new Error("Cross-tenant write refused: organizationId does not match the tenant.");
  }
  return { ...row, organizationId };
}

/**
 * A client that can only see and change ONE daycare's rows.
 *
 * Every query on a tenant model gets `organizationId` added automatically:
 * to `where` for reads, updates and deletes, to `data` for creates. A handler
 * can't forget the filter, because it never writes it.
 *
 * Two rules when using it:
 * - create rows with plain ids (`serviceId: …`), not nested `connect`;
 * - raw SQL ($queryRaw) is NOT scoped: add the filter yourself.
 */
export function forTenant(organizationId: string) {
  return schedulingDb.$extends({
    name: "tenant-scope",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!TENANT_MODELS.has(model)) return query(args);
          const scoped = { ...((args ?? {}) as Data) };

          switch (operation) {
            case "findUnique":
            case "findUniqueOrThrow":
            case "findFirst":
            case "findFirstOrThrow":
            case "findMany":
            case "count":
            case "aggregate":
            case "groupBy":
            case "update":
            case "updateMany":
            case "updateManyAndReturn":
            case "delete":
            case "deleteMany":
              // findUnique/update/delete accept extra filters next to the unique
              // key, so "id = X AND organizationId = mine" works everywhere.
              scoped.where = { ...(scoped.where as Data | undefined), organizationId };
              break;
            case "create":
              scoped.data = withOrganization(scoped.data, organizationId);
              break;
            case "createMany":
            case "createManyAndReturn":
              scoped.data = Array.isArray(scoped.data)
                ? scoped.data.map((row) => withOrganization(row, organizationId))
                : withOrganization(scoped.data, organizationId);
              break;
            case "upsert":
              scoped.where = { ...(scoped.where as Data | undefined), organizationId };
              scoped.create = withOrganization(scoped.create, organizationId);
              break;
            default:
              throw new Error(`The tenant-scoped client does not support ${model}.${operation}.`);
          }

          return query(scoped as typeof args);
        },
      },
    },
  });
}

export type TenantSchedulingDb = ReturnType<typeof forTenant>;

/** What repositories need: the tenant client and its transactions both fit. */
export type TenantQueries = Pick<TenantSchedulingDb, "service" | "booking" | "$queryRaw">;
