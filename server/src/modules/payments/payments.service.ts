import { prisma } from '../../lib/prisma';
import { Decimal } from '@prisma/client/runtime/library';

interface SandboxIntent {
  wristbandUuid: string;
  amount: number;
  createdAt: Date;
}

const SANDBOX_TTL = 30 * 60 * 1000;
let intentCounter = 0;
const sandboxIntents = new Map<string, SandboxIntent>();

export class PaymentService {
  createSandboxIntent(uuid: string, amount: number): string {
    const id = `sandbox_intent_${Date.now()}_${++intentCounter}`;
    sandboxIntents.set(id, { wristbandUuid: uuid, amount, createdAt: new Date() });
    return id;
  }

  getSandboxIntent(intentId: string): SandboxIntent | undefined {
    return sandboxIntents.get(intentId);
  }

  async confirmSandboxIntent(intentId: string, operatorId?: string, deviceId?: string) {
    const intent = sandboxIntents.get(intentId);
    if (!intent) throw new Error('INTENT_NOT_FOUND');
    if (Date.now() - intent.createdAt.getTime() > SANDBOX_TTL) {
      sandboxIntents.delete(intentId);
      throw new Error('INTENT_EXPIRED');
    }

    return await prisma.$transaction(async (tx) => {
      const [wristband] = await tx.$queryRaw<any[]>`
        SELECT * FROM "Wristband" WHERE "uuid" = ${intent.wristbandUuid}::uuid FOR UPDATE
      `;
      if (!wristband) throw new Error('WRISTBAND_NOT_FOUND');
      if (wristband.status !== 'ACTIVE') throw new Error('WRISTBAND_NOT_ACTIVE');

      const event = await tx.event.findUnique({ where: { id: wristband.eventId } });
      if (!event) throw new Error('EVENT_NOT_FOUND');
      if (event.status !== 'ACTIVE') throw new Error('EVENT_NOT_ACTIVE');

      const newBalance = new Decimal(wristband.cashBalance).add(intent.amount);

      await tx.wristband.update({
        where: { uuid: intent.wristbandUuid },
        data: { cashBalance: newBalance },
      });

      await tx.transaction.create({
        data: {
          wristbandUuid: intent.wristbandUuid,
          eventId: wristband.eventId,
          type: 'TOPUP',
          amount: new Decimal(intent.amount),
          paymentReference: intentId,
          operatorId,
          deviceId,
        },
      });

      sandboxIntents.delete(intentId);
      return { cashBalance: newBalance };
    });
  }
}
