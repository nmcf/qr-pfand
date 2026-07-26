import { PrismaClient } from '@prisma/client';

// Dev helper: directly set a wristband's balances (replaces the old seed-cash /
// seed-pfand scripts). Usage:
//   tsx scripts/set-balance.ts <wristband-uuid> [cash] [pfand]
const prisma = new PrismaClient();
const [uuid, cash, pfand] = process.argv.slice(2);

if (!uuid) {
  console.error('Usage: tsx scripts/set-balance.ts <wristband-uuid> [cash] [pfand]');
  process.exit(1);
}

async function main() {
  const data: { cashBalance?: number; pfandBalance?: number } = {};
  if (cash !== undefined) data.cashBalance = Number(cash);
  if (pfand !== undefined) data.pfandBalance = Number(pfand);

  if (Object.keys(data).length === 0) {
    console.error('Provide at least a cash and/or pfand amount.');
    process.exit(1);
  }

  const updated = await prisma.wristband.update({ where: { uuid }, data });
  console.log(
    `Updated ${updated.uuid}: cash €${updated.cashBalance}, pfand €${updated.pfandBalance}`
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
