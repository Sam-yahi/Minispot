import type { Request, RequestHandler } from "express";
import type { Role } from "../generated/identity/client";
import { AppError, forbidden, unauthenticated } from "../lib/app-error";
import { findActiveMembership } from "../modules/identity/services/organization.service";
import { forTenant } from "../modules/scheduling/db";

/**
 * Resolves the daycare this request works in, from the session ONLY (never
 * from a header, a query string or the body, which the browser controls),
 * and checks the membership is still valid on every request: removing a
 * staff member takes effect immediately.
 */
export const requireTenant: RequestHandler = async (req, _res, next) => {
  if (!req.auth) throw unauthenticated();

  const { userId, activeOrganizationId } = req.auth;
  const membership = activeOrganizationId
    ? await findActiveMembership(userId, activeOrganizationId)
    : null;
  if (!membership) {
    throw new AppError(403, "NO_ACTIVE_ORGANIZATION", "Choose a daycare to continue.");
  }

  req.tenant = {
    organizationId: membership.organizationId,
    role: membership.role,
    scheduling: forTenant(membership.organizationId),
  };
  next();
};

/** Use after requireTenant: `router.post("/services", requireTenant, requireRole("OWNER"), …)`. */
export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.tenant) throw unauthenticated();
    if (!roles.includes(req.tenant.role)) throw forbidden();
    next();
  };

/** For handlers placed after requireTenant: returns req.tenant with its type narrowed. */
export function getTenant(req: Request): NonNullable<Request["tenant"]> {
  if (!req.tenant) throw new Error("getTenant() used on a route without requireTenant.");
  return req.tenant;
}
