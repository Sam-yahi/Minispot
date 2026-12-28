// Prisma error codes we handle on purpose. Full list:
// https://www.prisma.io/docs/orm/reference/error-reference

interface PrismaLikeError {
  code?: unknown;
  meta?: unknown;
  message?: unknown;
}

function prismaCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const code = (error as PrismaLikeError).code;
  return typeof code === "string" ? code : undefined;
}

/** P2002: a unique constraint refused the write. `field` narrows it to one column. */
export function isUniqueViolation(error: unknown, field?: string): boolean {
  if (prismaCode(error) !== "P2002") return false;
  if (!field) return true;
  const { meta, message } = error as PrismaLikeError;
  return JSON.stringify(meta ?? {}).includes(field) || String(message ?? "").includes(field);
}

/** P2025: the record to update or delete was not found (or not visible to this tenant). */
export function isRecordNotFound(error: unknown): boolean {
  return prismaCode(error) === "P2025";
}
