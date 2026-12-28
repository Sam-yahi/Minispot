import type { TenantSchedulingDb } from "./db";

export interface SchedulingSettingsDto {
  organizationId: string;
  timezone: string;
  autoConfirm: boolean;
  minNoticeMinutes: number;
  horizonDays: number;
}

/**
 * Returns the daycare's booking settings, creating the defaults the first
 * time. (In Step 8 they are created when the "organization.created" event
 * arrives; this keeps the dashboard working until then.)
 *
 * `db` is the tenant-scoped client: even with a wrong id here, the extension
 * would force the query back to the tenant's own row.
 */
export async function getSettings(
  db: TenantSchedulingDb,
  organizationId: string,
): Promise<SchedulingSettingsDto> {
  return db.schedulingSettings.upsert({
    where: { organizationId },
    create: { organizationId },
    update: {},
    select: {
      organizationId: true,
      timezone: true,
      autoConfirm: true,
      minNoticeMinutes: true,
      horizonDays: true,
    },
  });
}
