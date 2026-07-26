import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const uuid = process.argv[2];
if (!uuid) {
  console.error('Usage: npx tsx seed-pfand.ts <wristband-uuid>');
  process.exit(1);
}

async function main() {
  const updated = await prisma.wristband.update({
    where: { uuid },
    data: {
      pfandBalance: 4.0,
    },
  });
  console.log(`\n✅ Pfand balance updated directly! New Pfand Balance: €${updated.pfandBalance}\n`);
}
main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
