import { prisma } from '../../lib/prisma';
import { Decimal } from '@prisma/client/runtime/library';

interface SandboxIntent {
  uuid: string;
  amount: number;
  createdAt: Date;
}

const SANDBOX_TTL = 30 * 60 * 1000;
let intentCounter = 0;
const sandboxIntents = new Map<string, SandboxIntent>();

export class PaymentService {
  createSandboxIntent(uuid: string, amount: number): string {
    const id = `sandbox_intent_${Date.now()}_${++intentCounter}`;
    sandboxIntents.set(id, { uuid, amount, createdAt: new Date() });
    return id;
  }

  async confirmSandboxIntent(intentId: string) {
    const intent = sandboxIntents.get(intentId);
    if (!intent) throw new Error('INTENT_NOT_FOUND');
    if (Date.now() - intent.createdAt.getTime() > SANDBOX_TTL) {
      sandboxIntents.delete(intentId);
      throw new Error('INTENT_EXPIRED');
    }

    sandboxIntents.delete(intentId);

    return await prisma.$transaction(async (tx) => {
      const [wristband] = await tx.$queryRaw<any[]>`
        SELECT * FROM "Wristband" WHERE "uuid" = ${intent.uuid}::uuid FOR UPDATE
      `;
      if (!wristband) throw new Error('WRISTBAND_NOT_FOUND');
      if (wristband.status !== 'ACTIVE') throw new Error('WRISTBAND_NOT_ACTIVE');

      const event = await tx.event.findUnique({ where: { id: wristband.eventId } });
      if (!event) throw new Error('EVENT_NOT_FOUND');
      if (event.status !== 'ACTIVE') throw new Error('EVENT_NOT_ACTIVE');

      const newBalance = new Decimal(wristband.cashBalance).add(intent.amount);

      await tx.wristband.update({
        where: { uuid: intent.uuid },
        data: { cashBalance: newBalance },
      });

      await tx.transaction.create({
        data: {
          wristbandUuid: intent.uuid,
          type: 'TOPUP',
          amount: new Decimal(intent.amount),
          paymentReference: intentId,
        },
      });

      return { cashBalance: newBalance };
    });
  }
}
