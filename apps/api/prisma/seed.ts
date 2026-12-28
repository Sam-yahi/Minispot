// Demo data: `npm run db:seed`. Safe to run again: it updates instead of duplicating.
// Both daycares are fictional.
import { hashPassword } from "../src/lib/password";
import { identityDb } from "../src/modules/identity/db";
import { schedulingDb } from "../src/modules/scheduling/db";

const password = process.env.SEED_PASSWORD ?? "minispot-demo-2026";

const daycares = [
  {
    name: "Garderie des Lilas",
    slug: "garderie-des-lilas",
    owner: { name: "Nadia Benali", email: "owner@lilas.example.com" },
  },
  {
    name: "Garderie du Parc",
    slug: "garderie-du-parc",
    owner: { name: "Marc Tremblay", email: "owner@parc.example.com" },
  },
] as const;

async function main() {
  const passwordHash = await hashPassword(password);

  for (const daycare of daycares) {
    const organization = await identityDb.organization.upsert({
      where: { slug: daycare.slug },
      update: { name: daycare.name },
      create: { name: daycare.name, slug: daycare.slug },
    });
    const user = await identityDb.user.upsert({
      where: { email: daycare.owner.email },
      update: { name: daycare.owner.name, passwordHash },
      create: { ...daycare.owner, passwordHash },
    });
    await identityDb.membership.upsert({
      where: { userId_organizationId: { userId: user.id, organizationId: organization.id } },
      update: { role: "OWNER" },
      create: { userId: user.id, organizationId: organization.id, role: "OWNER" },
    });

    // Scheduling side: default settings and one "tour" service.
    await schedulingDb.schedulingSettings.upsert({
      where: { organizationId: organization.id },
      update: {},
      create: { organizationId: organization.id },
    });
    const tour = await schedulingDb.service.findFirst({
      where: { organizationId: organization.id, name: "Visite guidée" },
    });
    if (!tour) {
      await schedulingDb.service.create({
        data: {
          organizationId: organization.id,
          name: "Visite guidée",
          description: "Tour of the daycare with the director.",
          durationMin: 30,
          capacity: 1,
        },
      });
    }

    console.log(`✔ ${daycare.name}  →  ${daycare.owner.email}  /  ${password}`);
  }
}

try {
  await main();
} finally {
  await Promise.allSettled([identityDb.$disconnect(), schedulingDb.$disconnect()]);
}
