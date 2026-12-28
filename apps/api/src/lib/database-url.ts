/**
 * Our URLs end with ?schema=<name> (Prisma's convention). The pg driver doesn't
 * know that parameter, so we take it out and pass it to the adapter instead.
 */
export function splitDatabaseUrl(url: string, fallbackSchema: string) {
  const parsed = new URL(url);
  const schema = parsed.searchParams.get("schema") ?? fallbackSchema;
  parsed.searchParams.delete("schema");
  return { connectionString: parsed.toString(), schema };
}
