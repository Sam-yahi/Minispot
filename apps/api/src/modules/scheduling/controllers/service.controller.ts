import type { Request, Response } from "express";
import { createServiceSchema, updateServiceSchema } from "@minispot/shared";
import { z } from "zod";
import { notFound } from "../../../lib/app-error";
import { getTenant } from "../../../middleware/tenant";
import * as serviceService from "../services/service.service";

/** A malformed id gets the same 404 as another daycare's service. */
function serviceId(req: Request): string {
  const id = z.uuid().safeParse(req.params.serviceId);
  if (!id.success) throw notFound("Service");
  return id.data;
}

export async function listServices(req: Request, res: Response) {
  const includeArchived = req.query.includeArchived === "true";
  res.json(await serviceService.listServices(getTenant(req).scheduling, { includeArchived }));
}

export async function getService(req: Request, res: Response) {
  res.json(await serviceService.getService(getTenant(req).scheduling, serviceId(req)));
}

export async function createService(req: Request, res: Response) {
  const { scheduling, organizationId } = getTenant(req);
  const input = createServiceSchema.parse(req.body);
  res.status(201).json(await serviceService.createService(scheduling, organizationId, input));
}

export async function updateService(req: Request, res: Response) {
  const { scheduling, organizationId } = getTenant(req);
  const id = serviceId(req);
  const changes = updateServiceSchema.parse(req.body);
  res.json(await serviceService.updateService(scheduling, organizationId, id, changes));
}

export async function archiveService(req: Request, res: Response) {
  const { scheduling, organizationId } = getTenant(req);
  res.json(await serviceService.archiveService(scheduling, organizationId, serviceId(req)));
}
