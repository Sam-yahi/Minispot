import { env } from "../../../config/env";
import { TOKEN_PATTERN, generateToken, sha256Hex } from "../../../lib/crypto";
import { identityDb, type IdentityDb } from "../db";
import {
  createSessionRecord,
  deleteExpiredSessions,
  deleteSessionById,
  deleteSessionByTokenHash,
  extendSession,
  findSessionByTokenHash,
} from "../repositories/session.repository";

const TTL_MS = env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;

export interface ValidSession {
  sessionId: string;
  userId: string;
  activeOrganizationId: string | null;
  expiresAt: Date;
  /** True when this request pushed the expiry forward: the cookie must be re-sent. */
  renewed: boolean;
}

/**
 * Creates a session and returns the raw token for the cookie.
 * Only the token's SHA-256 hash is stored.
 */
export async function createSession(
  db: IdentityDb,
  userId: string,
  activeOrganizationId: string | null,
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + TTL_MS);
  await createSessionRecord(db, {
    tokenHash: sha256Hex(token),
    userId,
    activeOrganizationId,
    expiresAt,
  });
  return { token, expiresAt };
}

/**
 * Looks up the session behind a cookie value.
 * Sliding expiry: once less than half of its lifetime is left, an active
 * session is extended, so people who use the app daily are never logged out,
 * while abandoned sessions still expire.
 */
export async function validateSessionToken(token: string): Promise<ValidSession | null> {
  if (!TOKEN_PATTERN.test(token)) return null;

  const session = await findSessionByTokenHash(identityDb, sha256Hex(token));
  if (!session) return null;

  const now = Date.now();
  if (session.expiresAt.getTime() <= now) {
    await deleteSessionById(identityDb, session.id);
    return null;
  }

  let expiresAt = session.expiresAt;
  let renewed = false;
  if (expiresAt.getTime() - now < TTL_MS / 2) {
    expiresAt = new Date(now + TTL_MS);
    await extendSession(identityDb, session.id, expiresAt);
    renewed = true;
  }

  return {
    sessionId: session.id,
    userId: session.userId,
    activeOrganizationId: session.activeOrganizationId,
    expiresAt,
    renewed,
  };
}

export async function revokeSessionToken(token: string): Promise<void> {
  if (!TOKEN_PATTERN.test(token)) return;
  await deleteSessionByTokenHash(identityDb, sha256Hex(token));
}

/** Run nightly (BullMQ job in Step 8; `npm run sessions:cleanup` until then). */
export function cleanupExpiredSessions(): Promise<number> {
  return deleteExpiredSessions(identityDb);
}
