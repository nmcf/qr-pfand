import { z } from 'zod';

export const LoginSchema = z.object({
  email: z.string().email(),
  // Bound only (no policy) at login so existing accounts aren't locked out; the
  // upper bound caps argon2 input size.
  password: z.string().min(1).max(128),
});

export type LoginInput = z.infer<typeof LoginSchema>;

export const CreateUserSchema = z.object({
  email: z.string().email(),
  // NIST-aligned minimum for new accounts; upper bound caps argon2 input size.
  password: z.string().min(8).max(128),
  name: z.string().min(2).max(140),
  role: z.enum(['ADMIN', 'OPERATOR', 'VENDOR']),
  eventId: z.string().uuid().optional(),
});

export type CreateUserInput = z.infer<typeof CreateUserSchema>;
