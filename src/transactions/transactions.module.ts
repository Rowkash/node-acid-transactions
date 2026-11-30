import { FastifyInstance } from 'fastify/types/instance';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { TransactionsRoutes } from '@/transactions/transactions.routes';
import { TransactionsService } from '@/transactions/services/transactions.service';
import { TransactionsController } from '@/transactions/transactions.controller';
import { QueueService } from '@/common/bull/bull-queues.service';
import { OutboxEventsService } from '@/transactions/services/outbox-events.service';
import { TransactionsWorker } from '@/transactions/transactions.worker';
import { ConfigService } from '@/common/config/config.service';

export class TransactionsModule {
  private readonly service: TransactionsService;
  private readonly controller: TransactionsController;
  private readonly routes: TransactionsRoutes;

  public readonly outboxEventsService: OutboxEventsService;
  public readonly transactionsWorker: TransactionsWorker;

  constructor(
    dbClient: NodePgDatabase,
    queueService: QueueService,
    configService: ConfigService,
  ) {
    this.service = new TransactionsService(dbClient);
    this.controller = new TransactionsController(this.service);
    this.routes = new TransactionsRoutes(this.controller);
    this.outboxEventsService = new OutboxEventsService(dbClient, queueService);
    this.transactionsWorker = new TransactionsWorker(
      configService,
      this.service,
    );
  }

  public registerRoutes(fastify: FastifyInstance) {
    this.routes.register(fastify);
  }
}
