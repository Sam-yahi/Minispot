import type { RequestHandler } from "express";
import { env } from "../config/env";
import { AppError } from "../lib/app-error";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defense #2 (SameSite=Lax cookies are #1). A malicious site can make a
 * visitor's browser send a POST with their cookie, but the browser always adds
 * an Origin header naming that site. We refuse any state-changing request from
 * an origin that isn't our web app.
 *
 * Requests without an Origin header come from non-browser clients (curl, tests,
 * server-to-server), which can't ride on a visitor's cookie, so they pass.
 */
export const originCheck: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.get("origin");
  if (origin !== undefined && origin !== env.WEB_ORIGIN) {
    throw new AppError(403, "FORBIDDEN_ORIGIN", "Request refused.");
  }
  next();
};
