import { JobsOptions, Queue } from 'bullmq';

import { JobsEnum } from '@/common/bull/enums/jobs.enums';
import { QueuesEnum } from '@/common/bull/enums/queues.enums';
import { ConfigService } from '@/common/config/config.service';
import { EnvEnum } from '@/common/config/env.enum';

export interface IAddJobPayload {
  queueName: QueuesEnum;
  name: JobsEnum;
  data: any;
  opts?: JobsOptions;
}

export type TBulkJobItem = Pick<IAddJobPayload, 'name' | 'data' | 'opts'>;

export interface IAddBulkJobsPayload {
  queueName: QueuesEnum;
  jobs: TBulkJobItem[];
}

export class QueueService {
  private queues = new Map<QueuesEnum, Queue>();

  constructor(private readonly configService: ConfigService) {
    this.configureQueues();
  }

  configureQueues() {
    const redisUri = this.configService.get(EnvEnum.REDIS_URI);
    console.log('Redis URI is ', redisUri);
    for (const name of Object.values(QueuesEnum)) {
      this.queues.set(name, new Queue(name, { connection: { url: redisUri } }));
    }
  }

  getQueue(name: QueuesEnum): Queue | undefined {
    return this.queues.get(name);
  }

  // async addJob(payload: IAddJobPayload) {
  //   const queue = this.getQueue(payload.queueName);
  //   if (!queue) {
  //     console.log(`Queue ${payload.queueName} not found`);
  //     return;
  //   }
  //
  //   const jobOptions: JobsOptions = {
  //     ...this.getJobOptions(),
  //     ...payload.opts,
  //   };
  //   await queue.add(payload.name, payload.data, jobOptions);
  // }

  async addBulkJobs(payload: IAddBulkJobsPayload) {
    const queue = this.getQueue(payload.queueName);
    if (!queue) {
      console.log(`Queue ${payload.queueName} not found`);
      return;
    }

    const jobsArr: TBulkJobItem[] = payload.jobs.map((job) => {
      return {
        ...job,
        opts: {
          ...this.getJobOptions(),
          ...job.opts,
        },
      };
    });
    await queue.addBulk(jobsArr);
  }

  private getJobOptions(): JobsOptions {
    return {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
    };
  }
}
