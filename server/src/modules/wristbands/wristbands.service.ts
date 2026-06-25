import { prisma } from '../../lib/prisma';
import { Decimal } from '@prisma/client/runtime/library';
import { getStripe } from '../../lib/stripe';

export class WristbandService {
  async getWristband(uuid: string) {
    const wristband = await prisma.wristband.findUnique({
      where: { uuid },
      include: { event: { select: { name: true, status: true, pfandValuePerItem: true, featuresPaymentsEnabled: true, featuresTopUpEnabled: true } } },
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
      featuresPaymentsEnabled: wristband.event.featuresPaymentsEnabled,
      featuresTopUpEnabled: wristband.event.featuresTopUpEnabled,
      recentTransactions,
    };
  }

  async debitPurchase(uuid: string, amount: number, operatorId?: string, deviceId?: string) {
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
          data: { wristbandUuid: uuid, eventId: wristband.eventId, type: 'PFAND_DEBIT', amount: pfandDeduction, operatorId, deviceId },
        });
      }

      if (cashDeduction.greaterThan(0)) {
        await tx.transaction.create({
          data: { wristbandUuid: uuid, eventId: wristband.eventId, type: 'CASH_DEBIT', amount: cashDeduction, operatorId, deviceId },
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

  async creditPfand(uuid: string, itemCount: number, itemType: 'CUP' | 'CAN', operatorId?: string, deviceId?: string) {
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
        data: { wristbandUuid: uuid, eventId: wristband.eventId, type: 'PFAND_CREDIT', amount: creditAmount, operatorId, deviceId },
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

  async markRefunded(uuid: string, operatorId?: string, deviceId?: string) {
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
          eventId: wristband.eventId,
          type: 'REFUND_PAYOUT',
          amount: payoutAmount,
          operatorId,
          deviceId,
        },
      });

      return {
        status: updated.status,
        payoutAmount,
      };
    });
  }
}
