import { FastifyInstance } from 'fastify';
import { VendorService } from './vendors.service';
import {
  VendorQuerySchema,
  UpdateVendorSchema,
  VendorTransactionQuerySchema,
} from './vendors.schema';

export default async function (fastify: FastifyInstance) {
  const vendorService = new VendorService();
  const adminGuards = { preValidation: [fastify.authenticate, fastify.requireRole('ADMIN')] };

  fastify.get('/', adminGuards, async (request) => {
    const query = VendorQuerySchema.parse(request.query);
    return await vendorService.listVendors(query);
  });

  fastify.get('/:vendorId', adminGuards, async (request, reply) => {
    const { vendorId } = request.params as { vendorId: string };
    try {
      return await vendorService.getVendor(vendorId);
    } catch (err: any) {
      return reply.code(404).send({ error: err.message });
    }
  });

  fastify.patch('/:vendorId', adminGuards, async (request, reply) => {
    const { vendorId } = request.params as { vendorId: string };
    const body = UpdateVendorSchema.parse(request.body);
    try {
      return await vendorService.updateVendor(vendorId, body);
    } catch (err: any) {
      const code = err.message === 'VENDOR_NOT_FOUND' ? 404 : 400;
      return reply.code(code).send({ error: err.message });
    }
  });

  fastify.get('/:vendorId/transactions', adminGuards, async (request) => {
    const { vendorId } = request.params as { vendorId: string };
    const query = VendorTransactionQuerySchema.parse(request.query);
    return await vendorService.getVendorTransactions(vendorId, query);
  });
}
