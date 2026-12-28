import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { Button } from "../../components/ui/Button";
import { api } from "../../lib/api";
import { Logo } from "../auth/AuthLayout";
import { useLogout, useSession, useSwitchOrganization } from "../auth/session";

interface SchedulingSettings {
  timezone: string;
  autoConfirm: boolean;
  minNoticeMinutes: number;
  horizonDays: number;
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-white p-5">
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      <div className="mt-3 text-sm text-ink-muted">{children}</div>
    </section>
  );
}

function Setting({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-t border-line py-2 first:border-t-0 first:pt-0">
      <dt>{label}</dt>
      <dd className="font-medium text-ink">{value}</dd>
    </div>
  );
}

/**
 * The walking skeleton's only protected page. It proves the whole chain works:
 * cookie → session → tenant → tenant-scoped query. Calendar and bookings
 * replace it in Step 7.
 */
export function DashboardPage() {
  const { data: me } = useSession();
  const logout = useLogout();
  const switchOrganization = useSwitchOrganization();
  const navigate = useNavigate();
  const organization = me?.activeOrganization;

  const settings = useQuery({
    queryKey: ["scheduling-settings", organization?.id],
    queryFn: () => api<SchedulingSettings>("/scheduling/settings"),
    enabled: Boolean(organization),
  });

  if (!me) return null;

  return (
    <div className="min-h-svh">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-4 px-4">
          <Logo />
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-ink-muted sm:inline">{me.user.name}</span>
            <Button
              variant="secondary"
              loading={logout.isPending}
              onClick={() => logout.mutate(undefined, { onSettled: () => navigate("/login") })}
            >
              Log out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10">
        {organization ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight">{organization.name}</h1>
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800">
                {organization.role === "OWNER" ? "Owner" : "Staff"}
              </span>
            </div>
            <p className="mt-1 text-sm text-ink-muted">
              Public booking page:{" "}
              <span className="font-medium text-ink">minispot.ca/{organization.slug}</span> (opens
              to parents in Step 6)
            </p>

            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <Card title="Booking settings">
                {settings.isPending && <p>Loading…</p>}
                {settings.isError && <p className="text-danger">Couldn't load the settings.</p>}
                {settings.data && (
                  <dl>
                    <Setting label="Time zone" value={settings.data.timezone} />
                    <Setting
                      label="New bookings"
                      value={
                        settings.data.autoConfirm
                          ? "Confirmed automatically"
                          : "Wait for you to confirm"
                      }
                    />
                    <Setting
                      label="Minimum notice"
                      value={`${settings.data.minNoticeMinutes / 60} hours`}
                    />
                    <Setting
                      label="Bookable up to"
                      value={`${settings.data.horizonDays} days ahead`}
                    />
                  </dl>
                )}
              </Card>

              <Card title="Coming next">
                <ul className="list-disc space-y-1.5 pl-5">
                  <li>Visit types and opening hours (Step 5)</li>
                  <li>Public booking page (Step 6)</li>
                  <li>Live calendar (Step 7)</li>
                </ul>
              </Card>
            </div>

            {me.memberships.length > 1 && (
              <div className="mt-6">
                <label htmlFor="switch-daycare" className="text-sm font-medium">
                  Switch daycare
                </label>
                <select
                  id="switch-daycare"
                  className="mt-1.5 block h-10 rounded-lg border border-line bg-white px-3 text-sm"
                  value={organization.id}
                  onChange={(event) => switchOrganization.mutate(event.target.value)}
                >
                  {me.memberships.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </>
        ) : (
          <Card title="No daycare yet">
            Your account isn't linked to a daycare. Ask an owner to invite you.
          </Card>
        )}
      </main>
    </div>
  );
}
