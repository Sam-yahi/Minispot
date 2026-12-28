import { z } from "zod";

// These schemas run twice: in the browser (instant form errors) and in the API
// (the real check). Sharing them guarantees both sides apply the exact same rules.

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/** Trimmed and lowercased, so "Sam@Mail.com " and "sam@mail.com" are the same account. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Enter a valid email address." }).max(254));

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: "Enter your name." })
    .max(100, { error: "Use 100 characters or fewer." }),
  email: emailSchema,
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, {
      error: `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
    })
    .max(PASSWORD_MAX_LENGTH, {
      error: `Use ${PASSWORD_MAX_LENGTH} characters or fewer.`,
    }),
  organizationName: z
    .string()
    .trim()
    .min(2, { error: "Enter your daycare's name." })
    .max(100, { error: "Use 100 characters or fewer." }),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1, { error: "Enter your password." })
    .max(PASSWORD_MAX_LENGTH, { error: "Invalid email or password." }),
});

export const switchOrganizationSchema = z.object({
  organizationId: z.uuid(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type SwitchOrganizationInput = z.infer<typeof switchOrganizationSchema>;

// ── API response shapes ─────────────────────────────────────────────────────

export type Role = "OWNER" | "STAFF";

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  locale: "fr" | "en";
  role: Role;
}

export interface MeResponse {
  user: { id: string; email: string; name: string };
  /** The daycare this session is working in; null if the user belongs to none. */
  activeOrganization: OrganizationSummary | null;
  memberships: OrganizationSummary[];
}

/** Every API error has this shape. `fields` is present for validation errors. */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string[]>;
  };
}
