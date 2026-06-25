import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const uuid = process.argv[2];
if (!uuid) {
  console.error('Usage: npx tsx seed-cash.ts <wristband-uuid>');
  process.exit(1);
}

async function main() {
  const updated = await prisma.wristband.update({
    where: { uuid },
    data: {
      cashBalance: 20.00,
    },
  });

  console.log(`\n✅ Wallet balance updated directly!`);
  console.log(`Wristband: ${updated.uuid}`);
  console.log(`New Cash Balance: €${updated.cashBalance}\n`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
