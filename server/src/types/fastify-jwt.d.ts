import '@fastify/jwt';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: {
      sub: string;
      role: 'ADMIN' | 'OPERATOR' | 'VENDOR';
      eventId?: string | null;
    };
    user: {
      sub: string;
      role: 'ADMIN' | 'OPERATOR' | 'VENDOR';
      eventId?: string | null;
    };
  }
}
