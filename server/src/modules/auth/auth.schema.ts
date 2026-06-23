import { z } from 'zod';

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export type LoginInput = z.infer<typeof LoginSchema>;

export const CreateUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(2),
  role: z.enum(['ADMIN', 'OPERATOR', 'VENDOR']),
  eventId: z.string().uuid().optional(),
});

export type CreateUserInput = z.infer<typeof CreateUserSchema>;
