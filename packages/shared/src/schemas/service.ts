import { z } from "zod";

// The same limits exist as CHECK constraints in Postgres (docs/03-database.md, 5.1).
export const SERVICE_DURATION = { min: 5, max: 480 } as const;
export const SERVICE_CAPACITY = { min: 1, max: 50 } as const;

export const ageGroupSchema = z.enum(["POUPONS", "TODDLERS", "PRESCHOOL"]);

const durationError = `Use a whole number of minutes from ${SERVICE_DURATION.min} to ${SERVICE_DURATION.max}.`;
const capacityError = `Use a whole number from ${SERVICE_CAPACITY.min} to ${SERVICE_CAPACITY.max}.`;

export const createServiceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: "Enter a name for this service." })
    .max(100, { error: "Use 100 characters or fewer." }),
  description: z
    .string()
    .trim()
    .max(500, { error: "Use 500 characters or fewer." })
    .nullable()
    .optional(),
  durationMin: z
    .int({ error: durationError })
    .min(SERVICE_DURATION.min, { error: durationError })
    .max(SERVICE_DURATION.max, { error: durationError }),
  /** Families per slot. Required: no hidden default, the owner decides. */
  capacity: z
    .int({ error: capacityError })
    .min(SERVICE_CAPACITY.min, { error: capacityError })
    .max(SERVICE_CAPACITY.max, { error: capacityError }),
  ageGroup: ageGroupSchema.nullable().optional(),
});

/** PATCH: send only what changes. */
export const updateServiceSchema = createServiceSchema
  .partial()
  .refine((changes) => Object.values(changes).some((value) => value !== undefined), {
    error: "Send at least one field to change.",
  });

export type AgeGroup = z.infer<typeof ageGroupSchema>;
export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;

/** A service as the API returns it. */
export interface ServiceDto {
  id: string;
  name: string;
  description: string | null;
  durationMin: number;
  capacity: number;
  ageGroup: AgeGroup | null;
  /** ISO date-time, or null while the service is offered. */
  archivedAt: string | null;
}
