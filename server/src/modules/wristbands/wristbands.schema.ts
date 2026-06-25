import { z } from 'zod';

export const CreditSchema = z.object({
  itemCount: z.number().int().min(1).max(50),
  itemType: z.enum(['CUP', 'CAN']),
  deviceId: z.string().optional(),
});

export type CreditInput = z.infer<typeof CreditSchema>;

export const DebitSchema = z.object({
  amount: z.number().positive(),
  deviceId: z.string().optional(),
});

export type DebitInput = z.infer<typeof DebitSchema>;

export const TopupSchema = z.object({
  amount: z.number().positive(),
});

export type TopupInput = z.infer<typeof TopupSchema>;

export const RefundRequestSchema = z.object({
  fullName: z.string().min(2),
  iban: z.string().min(8).max(34),
  bic: z.string().min(8).max(11),
});

export type RefundRequestInput = z.infer<typeof RefundRequestSchema>;
