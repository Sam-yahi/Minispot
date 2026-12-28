import type { CookieOptions, Response } from "express";
import { isProduction } from "../config/env";

// In production the name starts with "__Host-": browsers then only accept the
// cookie if it is Secure, has Path=/ and no Domain, so a subdomain can't plant
// or overwrite it. The prefix needs HTTPS, so development uses a plain name.
export const SESSION_COOKIE = isProduction ? "__Host-minispot_session" : "minispot_session";

const baseOptions: CookieOptions = {
  httpOnly: true, // JavaScript can't read it, so an XSS bug can't steal it
  secure: isProduction, // HTTPS only
  sameSite: "lax", // not sent on cross-site POSTs (first CSRF defense)
  path: "/",
};

export function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(SESSION_COOKIE, token, { ...baseOptions, expires: expiresAt });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, baseOptions);
}
