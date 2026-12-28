import type { Request, Response } from "express";
import { z } from "zod";
import { notFound, unauthenticated } from "../../../lib/app-error";
import { getOrganizationForMember } from "../services/organization.service";

const idParam = z.uuid();

export async function getOrganization(req: Request, res: Response) {
  if (!req.auth) throw unauthenticated();
  // A malformed id gets the same 404 as someone else's daycare.
  const id = idParam.safeParse(req.params.organizationId);
  if (!id.success) throw notFound("Organization");
  res.json(await getOrganizationForMember(req.auth.userId, id.data));
}
