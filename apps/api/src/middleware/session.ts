import type { RequestHandler } from "express";
import { unauthenticated } from "../lib/app-error";
import { SESSION_COOKIE, clearSessionCookie, setSessionCookie } from "../lib/session-cookie";
import { validateSessionToken } from "../modules/identity/services/session.service";

/**
 * Runs on every request. If the cookie holds a valid session, sets req.auth.
 * It never rejects: public routes work without a session. Routes that need
 * one add `requireAuth`.
 */
export const loadSession: RequestHandler = async (req, res, next) => {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== "string" || token === "") return next();

  const session = await validateSessionToken(token);
  if (!session) {
    clearSessionCookie(res); // expired or revoked: tidy up the browser
    return next();
  }

  if (session.renewed) setSessionCookie(res, token, session.expiresAt);
  req.auth = {
    userId: session.userId,
    sessionId: session.sessionId,
    activeOrganizationId: session.activeOrganizationId,
  };
  next();
};

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.auth) throw unauthenticated();
  next();
};
