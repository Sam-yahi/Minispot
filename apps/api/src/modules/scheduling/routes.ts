import { Router } from "express";
import { getTenant, requireRole, requireTenant } from "../../middleware/tenant";
import * as serviceController from "./controllers/service.controller";
import { getSettings } from "./settings.service";

// Every route here works inside ONE daycare: requireTenant runs first.
// Staff can read; only owners change how the daycare is set up.
export const schedulingRouter = Router();
schedulingRouter.use(requireTenant);
const ownerOnly = requireRole("OWNER");

schedulingRouter.get("/settings", async (req, res) => {
  const tenant = getTenant(req);
  res.json(await getSettings(tenant.scheduling, tenant.organizationId));
});

schedulingRouter.get("/services", serviceController.listServices);
schedulingRouter.post("/services", ownerOnly, serviceController.createService);
schedulingRouter.get("/services/:serviceId", serviceController.getService);
schedulingRouter.patch("/services/:serviceId", ownerOnly, serviceController.updateService);
// There is no DELETE: services are archived (US-04).
schedulingRouter.post("/services/:serviceId/archive", ownerOnly, serviceController.archiveService);
