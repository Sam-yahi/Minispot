import type { IdentityDb } from "../db";

export function createSessionRecord(
  db: IdentityDb,
  data: {
    tokenHash: string;
    userId: string;
    activeOrganizationId: string | null;
    expiresAt: Date;
  },
) {
  return db.session.create({ data });
}

export function findSessionByTokenHash(db: IdentityDb, tokenHash: string) {
  return db.session.findUnique({ where: { tokenHash } });
}

export function extendSession(db: IdentityDb, id: string, expiresAt: Date) {
  return db.session.update({ where: { id }, data: { expiresAt } });
}

export function setSessionActiveOrganization(
  db: IdentityDb,
  id: string,
  activeOrganizationId: string,
) {
  return db.session.update({ where: { id }, data: { activeOrganizationId } });
}

// deleteMany (not delete) so a session that is already gone is not an error.
export function deleteSessionById(db: IdentityDb, id: string) {
  return db.session.deleteMany({ where: { id } });
}

export function deleteSessionByTokenHash(db: IdentityDb, tokenHash: string) {
  return db.session.deleteMany({ where: { tokenHash } });
}

export async function deleteExpiredSessions(db: IdentityDb, now = new Date()): Promise<number> {
  const { count } = await db.session.deleteMany({ where: { expiresAt: { lte: now } } });
  return count;
}
