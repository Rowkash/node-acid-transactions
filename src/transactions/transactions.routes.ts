import { FastifyInstance } from 'fastify';

import { TransactionsController } from '@/transactions/transactions.controller';

export class TransactionsRoutes {
  constructor(private readonly controller: TransactionsController) {}

  register(app: FastifyInstance) {
    app.register(
      (router) => {
        router.post('/', (req, reply) => this.controller.create(req, reply));
        router.post('/async', (req, reply) =>
          this.controller.createAsync(req, reply),
        );
      },
      {
        prefix: '/transactions',
      },
    );
  }
}
