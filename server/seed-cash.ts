import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const updated = await prisma.wristband.update({
    where: { uuid: 'f8415d07-7df1-49eb-b717-c9512e788653' },
    data: {
      cashBalance: 20.00, // Forces the €20.00 cash allocation directly
    },
  });
  
  console.log(`\n✅ Wallet balance updated directly!`);
  console.log(`Wristband: ${updated.uuid}`);
  console.log(`New Cash Balance: €${updated.cashBalance}\n`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
