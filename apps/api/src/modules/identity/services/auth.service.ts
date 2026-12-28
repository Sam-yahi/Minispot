import type { LoginInput, MeResponse, RegisterInput } from "@minispot/shared";
import { AppError, notFound, unauthenticated } from "../../../lib/app-error";
import { getDummyHash, hashPassword, verifyPassword } from "../../../lib/password";
import { isUniqueViolation } from "../../../lib/prisma-errors";
import { identityDb } from "../db";
import { createMembership } from "../repositories/membership.repository";
import { createOrganization } from "../repositories/organization.repository";
import { addOutboxEvent } from "../repositories/outbox.repository";
import { setSessionActiveOrganization } from "../repositories/session.repository";
import { createUser, findUserByEmail, findUserById } from "../repositories/user.repository";
import {
  findActiveMembership,
  generateUniqueSlug,
  listActiveMemberships,
} from "./organization.service";
import { createSession, revokeSessionToken } from "./session.service";

// One generic message for "email already used", so the form doesn't confirm
// which emails have accounts more than it must. (Full protection needs email
// verification, planned later.)
const registrationFailed = () =>
  new AppError(400, "REGISTRATION_FAILED", "We couldn't create an account with these details.");

// Same message for "unknown email" and "wrong password" (no user enumeration).
const invalidCredentials = () =>
  new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.");

export interface NewSession {
  token: string;
  expiresAt: Date;
  userId: string;
  activeOrganizationId: string | null;
}

/**
 * US-01: creates the user, the daycare and the OWNER membership in ONE
 * transaction, records "organization.created" in the outbox, and logs the
 * owner in. If any step fails, nothing is saved.
 */
export async function register(input: RegisterInput): Promise<NewSession> {
  // Hash outside the transaction: it is slow on purpose and needs no database.
  const passwordHash = await hashPassword(input.password);

  // Two people can pick the same daycare name at the same moment: the second
  // insert then hits the unique slug index, and we simply try again.
  for (let attempt = 1; ; attempt++) {
    try {
      return await identityDb.$transaction(async (tx) => {
        if (await findUserByEmail(tx, input.email)) throw registrationFailed();

        const user = await createUser(tx, {
          email: input.email,
          name: input.name,
          passwordHash,
        });
        const organization = await createOrganization(tx, {
          name: input.organizationName,
          slug: await generateUniqueSlug(tx, input.organizationName),
        });
        await createMembership(tx, {
          userId: user.id,
          organizationId: organization.id,
          role: "OWNER",
        });
        await addOutboxEvent(tx, {
          organizationId: organization.id,
          type: "organization.created",
          aggregateId: organization.id,
          payload: {
            organizationId: organization.id,
            name: organization.name,
            slug: organization.slug,
            locale: organization.locale,
            ownerUserId: user.id,
          },
        });
        const session = await createSession(tx, user.id, organization.id);
        return { ...session, userId: user.id, activeOrganizationId: organization.id };
      });
    } catch (error) {
      if (isUniqueViolation(error, "email")) throw registrationFailed();
      if (isUniqueViolation(error, "slug") && attempt < 5) continue;
      throw error;
    }
  }
}

export async function login(input: LoginInput): Promise<NewSession> {
  const user = await findUserByEmail(identityDb, input.email);
  // Always run one argon2 verification, even for an unknown email (same timing).
  const passwordOk = await verifyPassword(
    user?.passwordHash ?? (await getDummyHash()),
    input.password,
  );
  if (!user || !passwordOk) throw invalidCredentials();

  // Start in the first active daycare; the user can switch later.
  const [firstMembership] = await listActiveMemberships(user.id);
  const activeOrganizationId = firstMembership?.id ?? null;
  const session = await createSession(identityDb, user.id, activeOrganizationId);
  return { ...session, userId: user.id, activeOrganizationId };
}

export function logout(token: string): Promise<void> {
  return revokeSessionToken(token);
}

export async function getMe(
  userId: string,
  activeOrganizationId: string | null,
): Promise<MeResponse> {
  const user = await findUserById(identityDb, userId);
  if (!user) throw unauthenticated();
  const memberships = await listActiveMemberships(userId);
  const activeOrganization = memberships.find((m) => m.id === activeOrganizationId) ?? null;
  return { user, activeOrganization, memberships };
}

/** For people who belong to several daycares. */
export async function switchActiveOrganization(
  sessionId: string,
  userId: string,
  organizationId: string,
): Promise<void> {
  if (!(await findActiveMembership(userId, organizationId))) throw notFound("Organization");
  await setSessionActiveOrganization(identityDb, sessionId, organizationId);
}
