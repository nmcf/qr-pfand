import { z } from 'zod';
import { VendorStatus } from '@prisma/client';

export const VendorQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().max(100).optional(),
  eventId: z.string().uuid().optional(),
});

export type VendorQueryInput = z.infer<typeof VendorQuerySchema>;

export const UpdateVendorSchema = z.object({
  status: z.nativeEnum(VendorStatus).optional(),
  eventIds: z.array(z.string().uuid()).optional(),
});

export type UpdateVendorInput = z.infer<typeof UpdateVendorSchema>;

export const VendorTransactionQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().max(100).optional(),
});

export type VendorTransactionQueryInput = z.infer<typeof VendorTransactionQuerySchema>;
