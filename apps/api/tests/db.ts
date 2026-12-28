import pg from "pg";

// Direct SQL access for tests: resetting tables and checking what was stored,
// independently of the code under test.

function baseUrl(): string {
  const url = new URL(process.env.IDENTITY_DATABASE_URL!);
  url.searchParams.delete("schema");
  return url.toString();
}

export async function withSql<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: baseUrl() });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export const sql = <T extends pg.QueryResultRow = Record<string, unknown>>(
  text: string,
  values: unknown[] = [],
) => withSql((client) => client.query<T>(text, values)).then((result) => result.rows);

/** Empties every table of every service (fast, keeps the schema). */
export async function resetDatabase(): Promise<void> {
  await withSql(async (client) => {
    const { rows } = await client.query<{ name: string }>(`
      SELECT format('%I.%I', schemaname, tablename) AS name
      FROM pg_tables
      WHERE schemaname IN ('identity', 'scheduling', 'notifications')
        AND tablename <> '_prisma_migrations'`);
    if (rows.length === 0) return;
    await client.query(`TRUNCATE ${rows.map((row) => row.name).join(", ")} CASCADE`);
  });
}
