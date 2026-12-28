import type { IdentityDb } from "../db";

export async function findTakenSlugs(db: IdentityDb, slugs: string[]): Promise<Set<string>> {
  const rows = await db.organization.findMany({
    where: { slug: { in: slugs } },
    select: { slug: true },
  });
  return new Set(rows.map((row) => row.slug));
}

export function createOrganization(db: IdentityDb, data: { name: string; slug: string }) {
  return db.organization.create({ data });
}
