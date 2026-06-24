import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const event = await prisma.event.create({
    data: {
      name: 'Solstice Beats 2026',
      status: 'DRAFT',
      pfandValuePerItem: 2.00,  // Standard €2.00 deposit
      minTopupAmount: 5.00,     // €5.00 threshold minimum
    },
  });
  
  console.log('\n🚀 Event created successfully!');
  console.log('----------------------------------------');
  console.log(`Event ID (UUID): ${event.id}`);
  console.log('----------------------------------------\n');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
