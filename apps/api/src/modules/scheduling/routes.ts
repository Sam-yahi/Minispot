import { Router } from "express";
import { getTenant, requireTenant } from "../../middleware/tenant";
import { getSettings } from "./settings.service";

// Every route here works inside ONE daycare: requireTenant runs first.
// Services, opening hours, closures and bookings arrive in Steps 5 and 6.
export const schedulingRouter = Router();
schedulingRouter.use(requireTenant);

schedulingRouter.get("/settings", async (req, res) => {
  const tenant = getTenant(req);
  res.json(await getSettings(tenant.scheduling, tenant.organizationId));
});
