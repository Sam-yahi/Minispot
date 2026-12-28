import { sql } from "./db";

/** Runs once before all test files: checks the test database is migrated. */
export default async function setup() {
  const url = new URL(process.env.IDENTITY_DATABASE_URL!);
  if (!url.pathname.endsWith("_test")) {
    throw new Error(
      `Refusing to run: tests empty every table, but the database "${url.pathname.slice(1)}" ` +
        `does not end with "_test". Check apps/api/.env.test.`,
    );
  }

  let tables: Array<{ count: string }>;
  try {
    tables = await sql<{ count: string }>(
      `SELECT count(*) FROM information_schema.tables WHERE table_schema = 'identity'`,
    );
  } catch (error) {
    throw new Error(
      `Can't reach the test database (${url.host}). Is Docker running? Try: npm run db:up`,
      { cause: error },
    );
  }
  if (Number(tables[0]?.count) === 0) {
    throw new Error("The test database has no tables yet. Run: npm run db:deploy:test");
  }
}
