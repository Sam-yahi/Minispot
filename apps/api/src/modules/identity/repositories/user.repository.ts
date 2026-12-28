import type { IdentityDb } from "../db";

// Repositories are the only code that talks to Prisma. Each function takes the
// client as its first argument, so a service can pass a transaction instead.

export function findUserByEmail(db: IdentityDb, email: string) {
  return db.user.findUnique({ where: { email } });
}

export function findUserById(db: IdentityDb, id: string) {
  return db.user.findUnique({
    where: { id },
    select: { id: true, email: true, name: true },
  });
}

export function createUser(
  db: IdentityDb,
  data: { email: string; name: string; passwordHash: string },
) {
  return db.user.create({ data, select: { id: true, email: true, name: true } });
}
