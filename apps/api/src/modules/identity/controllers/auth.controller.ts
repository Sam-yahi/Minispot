import type { Request, Response } from "express";
import { loginSchema, registerSchema, switchOrganizationSchema } from "@minispot/shared";
import { unauthenticated } from "../../../lib/app-error";
import { SESSION_COOKIE, clearSessionCookie, setSessionCookie } from "../../../lib/session-cookie";
import * as auth from "../services/auth.service";

// Controllers only translate HTTP <-> service calls: parse the input with the
// shared Zod schema (a ZodError becomes a 400), call the service, shape the
// response. No business rules and no database access here.

function requireSession(req: Request) {
  if (!req.auth) throw unauthenticated();
  return req.auth;
}

export async function register(req: Request, res: Response) {
  const input = registerSchema.parse(req.body);
  const session = await auth.register(input);
  setSessionCookie(res, session.token, session.expiresAt);
  res.status(201).json(await auth.getMe(session.userId, session.activeOrganizationId));
}

export async function login(req: Request, res: Response) {
  const input = loginSchema.parse(req.body);
  const session = await auth.login(input);
  setSessionCookie(res, session.token, session.expiresAt);
  res.json(await auth.getMe(session.userId, session.activeOrganizationId));
}

export async function logout(req: Request, res: Response) {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token === "string") await auth.logout(token);
  clearSessionCookie(res);
  res.status(204).end();
}

export async function me(req: Request, res: Response) {
  const { userId, activeOrganizationId } = requireSession(req);
  res.json(await auth.getMe(userId, activeOrganizationId));
}

export async function switchOrganization(req: Request, res: Response) {
  const { userId, sessionId } = requireSession(req);
  const { organizationId } = switchOrganizationSchema.parse(req.body);
  await auth.switchActiveOrganization(sessionId, userId, organizationId);
  res.json(await auth.getMe(userId, organizationId));
}
