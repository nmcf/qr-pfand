import { prisma } from '../../lib/prisma';
import { Decimal } from '@prisma/client/runtime/library';
import { getStripe } from '../../lib/stripe';

export class WristbandService {
  async getWristband(uuid: string) {
    const wristband = await prisma.wristband.findUnique({
      where: { uuid },
      include: { event: { select: { name: true, status: true, pfandValuePerItem: true } } },
    });
    if (!wristband) throw new Error('WRISTBAND_NOT_FOUND');

    const recentTransactions = await prisma.transaction.findMany({
      where: { wristbandUuid: uuid },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    return {
      uuid: wristband.uuid,
      pfandBalance: wristband.pfandBalance,
      cashBalance: wristband.cashBalance,
      status: wristband.status,
      eventName: wristband.event.name,
      eventStatus: wristband.event.status,
      pfandValuePerItem: wristband.event.pfandValuePerItem,
      recentTransactions,
    };
  }

  async debitPurchase(uuid: string, amount: number) {
    const chargeTotal = new Decimal(amount);

    return await prisma.$transaction(async (tx) => {
      const [wristband] = await tx.$queryRaw<any[]>`
        SELECT * FROM "Wristband" WHERE "uuid" = ${uuid}::uuid FOR UPDATE
      `;
      if (!wristband) throw new Error('WRISTBAND_NOT_FOUND');
      if (wristband.status !== 'ACTIVE') throw new Error('WRISTBAND_NOT_ACTIVE');

      const event = await tx.event.findUnique({ where: { id: wristband.eventId } });
      if (!event) throw new Error('EVENT_NOT_FOUND');
      if (event.status === 'ENDED') throw new Error('EVENT_ENDED_FREEZE');

      const currentPfand = new Decimal(wristband.pfandBalance);
      const currentCash = new Decimal(wristband.cashBalance);
      const combinedFunds = currentPfand.add(currentCash);

      if (combinedFunds.lessThan(chargeTotal)) {
        throw new Error('INSUFFICIENT_FUNDS');
      }

      let pfandDeduction = new Decimal(0);
      let cashDeduction = new Decimal(0);

      if (currentPfand.greaterThanOrEqualTo(chargeTotal)) {
        pfandDeduction = chargeTotal;
      } else {
        pfandDeduction = currentPfand;
        cashDeduction = chargeTotal.minus(currentPfand);
      }

      const updated = await tx.wristband.update({
        where: { uuid },
        data: {
          pfandBalance: currentPfand.minus(pfandDeduction),
          cashBalance: currentCash.minus(cashDeduction),
        },
      });

      if (pfandDeduction.greaterThan(0)) {
        await tx.transaction.create({
          data: { wristbandUuid: uuid, type: 'PFAND_DEBIT', amount: pfandDeduction },
        });
      }

      if (cashDeduction.greaterThan(0)) {
        await tx.transaction.create({
          data: { wristbandUuid: uuid, type: 'CASH_DEBIT', amount: cashDeduction },
        });
      }

      return {
        pfandDeducted: pfandDeduction,
        cashDeducted: cashDeduction,
        newPfandBalance: updated.pfandBalance,
        newCashBalance: updated.cashBalance,
      };
    });
  }

  async creditPfand(uuid: string, itemCount: number, itemType: 'CUP' | 'CAN') {
    return await prisma.$transaction(async (tx) => {
      const [wristband] = await tx.$queryRaw<any[]>`
        SELECT * FROM "Wristband" WHERE "uuid" = ${uuid}::uuid FOR UPDATE
      `;
      if (!wristband) throw new Error('WRISTBAND_NOT_FOUND');
      if (wristband.status !== 'ACTIVE') throw new Error('WRISTBAND_NOT_ACTIVE');

      const event = await tx.event.findUnique({ where: { id: wristband.eventId } });
      if (!event) throw new Error('EVENT_NOT_FOUND');
      if (event.status === 'ENDED') throw new Error('EVENT_ENDED_FREEZE');

      const creditAmount = new Decimal(event.pfandValuePerItem).mul(itemCount);

      const updated = await tx.wristband.update({
        where: { uuid },
        data: { pfandBalance: { increment: creditAmount } },
      });

      await tx.transaction.create({
        data: { wristbandUuid: uuid, type: 'PFAND_CREDIT', amount: creditAmount },
      });

      return {
        pfandBalance: updated.pfandBalance,
        cashBalance: updated.cashBalance,
      };
    });
  }

  async requestRefund(uuid: string, fullName: string, iban: string, bic: string) {
    const wristband = await prisma.wristband.findUnique({
      where: { uuid },
      include: { event: true },
    });
    if (!wristband) throw new Error('WRISTBAND_NOT_FOUND');
    if (wristband.event.status !== 'ENDED') throw new Error('EVENT_NOT_ENDED');
    if (wristband.status !== 'ACTIVE') throw new Error('WRISTBAND_NOT_ACTIVE');

    const totalBalance = new Decimal(wristband.pfandBalance).add(new Decimal(wristband.cashBalance));
    if (totalBalance.isZero()) throw new Error('NO_BALANCE_TO_REFUND');

    return await prisma.wristband.update({
      where: { uuid },
      data: {
        refundName: fullName,
        refundIban: iban,
        refundBic: bic,
        status: 'REFUND_REQUESTED',
      },
    });
  }

  async executeSandboxTopup(uuid: string, amount: number) {
    return await prisma.$transaction(async (tx) => {
      const [wristband] = await tx.$queryRaw<any[]>`
        SELECT * FROM "Wristband" WHERE "uuid" = ${uuid}::uuid FOR UPDATE
      `;
      if (!wristband) throw new Error('WRISTBAND_NOT_FOUND');
      if (wristband.status !== 'ACTIVE') throw new Error('WRISTBAND_NOT_ACTIVE');

      const event = await tx.event.findUnique({ where: { id: wristband.eventId } });
      if (!event) throw new Error('EVENT_NOT_FOUND');
      if (event.status !== 'ACTIVE') throw new Error('EVENT_NOT_ACTIVE');

      const newBalance = new Decimal(wristband.cashBalance).add(amount);

      await tx.wristband.update({
        where: { uuid },
        data: { cashBalance: newBalance },
      });

      await tx.transaction.create({
        data: { wristbandUuid: uuid, type: 'TOPUP', amount: new Decimal(amount) },
      });

      return { cashBalance: newBalance };
    });
  }

  async createStripeCheckoutSession(uuid: string, amount: number, origin: string) {
    const amountInCents = Math.round(amount * 100);
    const stripe = getStripe();

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{
        price_data: {
          currency: 'eur',
          product_data: { name: 'Cash Top-Up' },
          unit_amount: amountInCents,
        },
        quantity: 1,
      }],
      payment_intent_data: {
        metadata: { wristbandUuid: uuid },
      },
      success_url: `${origin}/w/${uuid}?payment=success`,
      cancel_url: `${origin}/w/${uuid}?payment=cancelled`,
    });

    return session.url!;
  }

  async markRefunded(uuid: string) {
    return await prisma.$transaction(async (tx) => {
      const [wristband] = await tx.$queryRaw<any[]>`
        SELECT * FROM "Wristband" WHERE "uuid" = ${uuid}::uuid FOR UPDATE
      `;
      if (!wristband) throw new Error('WRISTBAND_NOT_FOUND');
      if (wristband.status !== 'REFUND_REQUESTED') throw new Error('NOT_REFUND_REQUESTED');

      const payoutAmount = new Decimal(wristband.pfandBalance).add(new Decimal(wristband.cashBalance));

      const updated = await tx.wristband.update({
        where: { uuid },
        data: {
          status: 'REFUND_PAID',
          pfandBalance: new Decimal(0),
          cashBalance: new Decimal(0),
        },
      });

      await tx.transaction.create({
        data: {
          wristbandUuid: uuid,
          type: 'REFUND_PAYOUT',
          amount: payoutAmount,
        },
      });

      return {
        status: updated.status,
        payoutAmount,
      };
    });
  }
}
