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
  // Captured at top-up and stored on the wristband so it can be used as an
  // ownership check when a refund is later requested for this band.
  email: z.string().email().max(254),
});

export type TopupInput = z.infer<typeof TopupSchema>;

// IBAN: 2-letter country + 2 check digits + up to 30 alphanumerics.
// BIC: 6 letters + 2 alphanumerics, with an optional 3-char branch code.
const IBAN_REGEX = /^[A-Z]{2}[0-9]{2}[A-Z0-9]{1,30}$/;
const BIC_REGEX = /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/;

// Normalise before validating: strip spaces/hyphens and upper-case, so
// "de89 3704 0044 0532 0130 00" is accepted and stored canonically.
const normaliseBankCode = (v: string) => v.replace(/[\s-]/g, '').toUpperCase();

export const RefundRequestSchema = z.object({
  fullName: z.string().min(2).max(140),
  iban: z
    .string()
    .transform(normaliseBankCode)
    .refine((v) => IBAN_REGEX.test(v), { message: 'INVALID_IBAN' }),
  bic: z
    .string()
    .transform(normaliseBankCode)
    .refine((v) => BIC_REGEX.test(v), { message: 'INVALID_BIC' }),
  // Must match the email captured when the band was topped up (proof of ownership).
  email: z.string().email().max(254),
});

export type RefundRequestInput = z.infer<typeof RefundRequestSchema>;

export const MarkRefundedSchema = z.object({
  deviceId: z.string().optional(),
});

export type MarkRefundedInput = z.infer<typeof MarkRefundedSchema>;
