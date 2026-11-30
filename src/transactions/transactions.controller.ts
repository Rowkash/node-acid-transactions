import { constants as statusCode } from 'http2';
import { FastifyReply, FastifyRequest } from 'fastify';
import { TransactionsService } from '@/transactions/services/transactions.service';

import { createTransactionSchema } from '@/transactions/dto/transaction-create.dto';

export class TransactionsController {
  constructor(private readonly service: TransactionsService) {}

  async create(req: FastifyRequest, res: FastifyReply) {
    const body = createTransactionSchema.parse(req.body);
    const transaction = await this.service.create(body);
    res.statusCode = statusCode.HTTP_STATUS_CREATED;
    return transaction;
  }
  async createAsync(req: FastifyRequest, res: FastifyReply) {
    const body = createTransactionSchema.parse(req.body);
    const transaction = await this.service.createAsync(body);
    res.statusCode = statusCode.HTTP_STATUS_ACCEPTED;
    return transaction;
  }
}
