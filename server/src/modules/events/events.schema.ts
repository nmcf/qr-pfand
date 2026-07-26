import { z } from 'zod';
import { TransactionType } from '@prisma/client';

export const CreateEventSchema = z.object({
  name: z.string().min(3),
  pfandValuePerItem: z.number().positive(),
  minTopupAmount: z.number().positive(),
  featuresPaymentsEnabled: z.boolean().optional().default(true),
  featuresTopUpEnabled: z.boolean().optional().default(true),
});

export type CreateEventInput = z.infer<typeof CreateEventSchema>;

export const GenerateCodesSchema = z.object({
  count: z.number().int().min(1).max(5000),
});

export type GenerateCodesInput = z.infer<typeof GenerateCodesSchema>;

export const UpdateStatusSchema = z.object({
  status: z.enum(['DRAFT', 'ACTIVE', 'ENDED']),
});

export type UpdateStatusInput = z.infer<typeof UpdateStatusSchema>;

export const UpdateEventSchema = z.object({
  featuresPaymentsEnabled: z.boolean().optional(),
  featuresTopUpEnabled: z.boolean().optional(),
});

export type UpdateEventInput = z.infer<typeof UpdateEventSchema>;

export const TransactionQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  type: z.nativeEnum(TransactionType).optional(),
  search: z.string().max(100).optional(),
});

export type TransactionQueryInput = z.infer<typeof TransactionQuerySchema>;

export const WristbandQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().max(100).optional(),
});

export type WristbandQueryInput = z.infer<typeof WristbandQuerySchema>;
