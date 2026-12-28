import { createHash, randomBytes } from "node:crypto";

/**
 * 32 random bytes = 256 bits, written as 43 URL-safe characters.
 * Impossible to guess, so it can safely identify a session.
 */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * What we store instead of the token. SHA-256 is enough here (no need for a
 * slow hash like argon2): the token is random, so there is nothing to guess.
 * A stolen database then holds no usable session.
 */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
