import { Job, Worker } from 'bullmq';

import {
  IOutboxTransferEventPayload,
  TransactionsService,
} from '@/transactions/services/transactions.service';
import { EnvEnum } from '@/common/config/env.enum';
import { QueuesEnum } from '@/common/bull/enums/queues.enums';
import { ConfigService } from '@/common/config/config.service';
import { Jobs, JobsEnum } from '@/common/bull/enums/jobs.enums';

export class TransactionsWorker {
  private readonly worker: Worker<any, any, JobsEnum>;

  constructor(
    private readonly configService: ConfigService,
    private readonly transactionsService: TransactionsService,
  ) {
    this.worker = this.configureWorker();
    this.initListeners();
    console.log('Transactions Worker run - ', this.worker.isRunning());
  }

  private configureWorker() {
    const redisUri = this.configService.get(EnvEnum.REDIS_URI);
    const limiterDuration = this.configService.get(
      EnvEnum.TRANSFER_WORKER_RATE_LIMIT_DURATION_MS,
    );
    const limiterMax = this.configService.get(
      EnvEnum.TRANSFER_WORKER_RATE_LIMIT_MAX,
    );
    const concurrency = this.configService.get(
      EnvEnum.TRANSFER_WORKER_CONCURRENCY,
    );
    console.log(limiterDuration, limiterMax, concurrency);
    return new Worker<any, any, JobsEnum>(
      QueuesEnum.TRANSFER_QUEUE,
      (job) => this.handle(job),
      {
        connection: { url: redisUri },
        limiter: { duration: limiterDuration, max: limiterMax },
        concurrency,
      },
    );
  }

  private initListeners() {
    this.worker.on('failed', (job, err) => {
      console.error(`Job failed: ${job?.id}`, err);
    });
    this.worker.on('closed', () => console.info('Worker closed'));
  }

  public async close() {
    await this.worker.close();
  }

  private async handle(job: Job<any, any, JobsEnum>): Promise<void> {
    switch (job.name) {
      case Jobs.MoneyTransferred:
        await this.transactionsService.transferFunds(
          job.data as IOutboxTransferEventPayload,
        );
        break;
      default:
        return;
    }
  }
}
