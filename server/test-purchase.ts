import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  const uuid = 'f8415d07-7df1-49eb-b717-c9512e788653';
  const totalCost = 7.5; // €7.50 transaction

  // Use a transaction isolation block just like your backend service
  const outcome = await prisma.$transaction(async (tx) => {
    const wristband = await tx.wristband.findUniqueOrThrow({
      where: { uuid },
    });

    const currentPfand = Number(wristband.pfandBalance || 0);
    const currentCash = Number(wristband.cashBalance || 0);

    // Multi-wallet logic priority: Drain Pfand credits first!
    const pfandContribution = Math.min(currentPfand, totalCost);
    const remainingCost = totalCost - pfandContribution;

    if (currentCash < remainingCost) {
      throw new Error('Insufficient funds across wallets');
    }

    return await tx.wristband.update({
      where: { uuid },
      data: {
        pfandBalance: currentPfand - pfandContribution,
        cashBalance: currentCash - remainingCost,
      },
    });
  });

  console.log(`\n🎉 Transaction successfully executed in ledger!`);
  console.log(`----------------------------------------`);
  console.log(`New Pfand Balance: €${outcome.pfandBalance.toFixed(2)} (Expected €0.00)`);
  console.log(`New Cash Balance:  €${outcome.cashBalance.toFixed(2)} (Expected €16.50)`);
  console.log(`----------------------------------------\n`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
