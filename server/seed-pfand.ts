import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  const updated = await prisma.wristband.update({
    where: { uuid: 'f8415d07-7df1-49eb-b717-c9512e788653' },
    data: {
      pfandBalance: 4.00, // Injects 2 cups * €2.00 rule directly
    },
  });
  console.log(`\n✅ Pfand balance updated directly! New Pfand Balance: €${updated.pfandBalance}\n`);
}
main().catch(console.error).finally(() => prisma.$disconnect());
