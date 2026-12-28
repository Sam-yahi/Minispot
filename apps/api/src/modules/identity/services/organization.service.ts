import { slugCandidates, type OrganizationSummary } from "@minispot/shared";
import type { Role } from "../../../generated/identity/client";
import { notFound } from "../../../lib/app-error";
import { identityDb, type IdentityDb } from "../db";
import { findTakenSlugs } from "../repositories/organization.repository";
import { findMembership, listMembershipsForUser } from "../repositories/membership.repository";

type MembershipWithOrganization = NonNullable<Awaited<ReturnType<typeof findMembership>>>;

export function toOrganizationSummary(membership: MembershipWithOrganization): OrganizationSummary {
  const { id, name, slug, locale } = membership.organization;
  return { id, name, slug, locale, role: membership.role };
}

/**
 * The tenant check used by every protected request: is this user a member of
 * this daycare, and is the daycare active? Returns null otherwise.
 */
export async function findActiveMembership(
  userId: string,
  organizationId: string,
): Promise<{ organizationId: string; role: Role; summary: OrganizationSummary } | null> {
  const membership = await findMembership(identityDb, userId, organizationId);
  if (!membership || membership.organization.status !== "ACTIVE") return null;
  return { organizationId, role: membership.role, summary: toOrganizationSummary(membership) };
}

export async function listActiveMemberships(userId: string): Promise<OrganizationSummary[]> {
  const memberships = await listMembershipsForUser(identityDb, userId);
  return memberships
    .filter((membership) => membership.organization.status === "ACTIVE")
    .map(toOrganizationSummary);
}

/**
 * A daycare's details, only for its members. Anyone else gets the same 404 as
 * for an id that doesn't exist, so outsiders learn nothing.
 */
export async function getOrganizationForMember(
  userId: string,
  organizationId: string,
): Promise<OrganizationSummary> {
  const membership = await findActiveMembership(userId, organizationId);
  if (!membership) throw notFound("Organization");
  return membership.summary;
}

/** First free slug among "garderie-des-lilas", "garderie-des-lilas-2", … */
export async function generateUniqueSlug(
  db: IdentityDb,
  organizationName: string,
): Promise<string> {
  const candidates = slugCandidates(organizationName);
  const taken = await findTakenSlugs(db, candidates);
  const free = candidates.find((slug) => !taken.has(slug));
  if (free) return free;
  // 20 daycares with the same name: fall back to a random suffix.
  return `${candidates[0]!.slice(0, 51)}-${crypto.randomUUID().slice(0, 8)}`;
}
