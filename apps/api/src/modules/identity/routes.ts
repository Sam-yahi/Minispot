import { Router } from "express";
import { requireAuth } from "../../middleware/session";
import * as authController from "./controllers/auth.controller";
import * as organizationController from "./controllers/organization.controller";

// Routes only map URLs to controllers and add the guards they need.
export const identityRouter = Router();

identityRouter.post("/auth/register", authController.register);
identityRouter.post("/auth/login", authController.login);
identityRouter.post("/auth/logout", authController.logout);
identityRouter.get("/auth/me", requireAuth, authController.me);
identityRouter.post("/auth/active-organization", requireAuth, authController.switchOrganization);

identityRouter.get(
  "/organizations/:organizationId",
  requireAuth,
  organizationController.getOrganization,
);
