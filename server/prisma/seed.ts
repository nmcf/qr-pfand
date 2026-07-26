import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

// Baseline seed, run via `pnpm db:seed` (or automatically by `prisma migrate reset`).
// Idempotent: safe to run repeatedly.
const prisma = new PrismaClient();

async function main() {
  const passwordHash = await argon2.hash('securePassword123');

  const admin = await prisma.user.upsert({
    where: { email: 'admin@festival.com' },
    update: { name: 'Event Director', role: 'ADMIN', status: 'ACTIVE', passwordHash },
    create: { email: 'admin@festival.com', name: 'Event Director', role: 'ADMIN', passwordHash },
  });

  // Event has no natural unique key, so guard the demo event by name.
  let event = await prisma.event.findFirst({ where: { name: 'Solstice Beats 2026' } });
  if (!event) {
    event = await prisma.event.create({
      data: {
        name: 'Solstice Beats 2026',
        status: 'DRAFT',
        pfandValuePerItem: 2.0,
        minTopupAmount: 5.0,
      },
    });
  }

  console.log(`Seeded admin: ${admin.email}`);
  console.log(`Demo event:  ${event.name} (${event.id})`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
