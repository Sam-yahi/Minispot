import type { Role } from "../generated/identity/client";
import type { TenantSchedulingDb } from "../modules/scheduling/db";

// Adds our own fields to Express's Request type, filled in by the middleware.
declare global {
  namespace Express {
    interface Request {
      /** Set by loadSession when the cookie holds a valid session. */
      auth?: {
        userId: string;
        sessionId: string;
        activeOrganizationId: string | null;
      };
      /** Set by requireTenant: the daycare this request works in. */
      tenant?: {
        organizationId: string;
        role: Role;
        /** Scheduling client scoped to this daycare. */
        scheduling: TenantSchedulingDb;
      };
    }
  }
}

export {};
