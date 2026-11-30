import { inArray, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  outboxEventsTable,
  TOutboxEventsSchema,
} from '@/transactions/schemas/outbox-events.schema';
import { OutboxEventsStatusEnum } from '@/transactions/enums/outbox-events.enum';
import { QueueService, TBulkJobItem } from '@/common/bull/bull-queues.service';
import { JobsEnum } from '@/common/bull/enums/jobs.enums';
import { QueuesEnum } from '@/common/bull/enums/queues.enums';

export type TFetchedOutboxEvent = Pick<
  TOutboxEventsSchema,
  'id' | 'eventType' | 'payload'
>;

export class OutboxEventsService {
  private recoveryTimer?: NodeJS.Timeout;
  private isStoppingOutboxPublisher = false;

  constructor(
    private readonly dbClient: NodePgDatabase,
    private readonly queueService: QueueService,
  ) {}

  async startOutboxPublisher() {
    console.log(`Starting outbox publisher`);
    while (!this.isStoppingOutboxPublisher) {
      try {
        // get batch of events
        const events = await this.getOutboxEvents();
        if (events.length === 0) {
          await this.sleep(300);
          continue;
        }
        // get batch of events

        // add jobs to queue
        const jobs = events.map((event): TBulkJobItem => ({
          name: event.eventType as JobsEnum,
          data: event.payload,
          opts: {
            jobId: event.id,
            removeOnComplete: true,
            removeOnFail: 1000,
          },
        }));

        await this.queueService.addBulkJobs({
          queueName: QueuesEnum.TRANSFER_QUEUE,
          jobs,
        });
        // add jobs to queue

        // set batch of events as Completed
        const eventIds = events.map((e) => e.id);
        await this.markAsCompleted(eventIds);
        // set batch of events as Completed
      } catch (error) {
        console.error('Error due publishing outbox events to BullMQ:', error);
        await this.sleep(1000);
      }
    }
  }

  private async getOutboxEvents(limit = 100): Promise<TFetchedOutboxEvent[]> {
    return this.dbClient.transaction(async (tx) => {
      const result = await tx.execute(sql`
      WITH batch AS (
        SELECT id, event_type, payload
        FROM ${outboxEventsTable}
        WHERE status = ${OutboxEventsStatusEnum.PENDING}
        ORDER BY created_at ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE ${outboxEventsTable}
      SET status = ${OutboxEventsStatusEnum.PROCESSING}, updated_at = NOW()
      FROM batch
      WHERE ${outboxEventsTable}.id = batch.id
      RETURNING
        ${outboxEventsTable}.id,
        ${outboxEventsTable}.event_type AS "eventType",
        ${outboxEventsTable}.payload;
    `);

      return result.rows as TFetchedOutboxEvent[];
    });
  }

  private async markAsCompleted(eventIds: string[]) {
    if (eventIds.length === 0) return;

    await this.dbClient
      .update(outboxEventsTable)
      .set({
        status: OutboxEventsStatusEnum.COMPLETED,
        updatedAt: new Date(),
      })
      .where(inArray(outboxEventsTable.id, eventIds));
  }

  startEventsRecoveryLoop(intervalMs = 30_000, stuckTimeoutMinutes = 5) {
    if (this.recoveryTimer) return;
    this.recoveryTimer = setInterval(() => {
      void this.runEventsRecoveryCycle(stuckTimeoutMinutes);
    }, intervalMs);
  }

  private async runEventsRecoveryCycle(
    stuckTimeoutMinutes: number,
  ): Promise<void> {
    try {
      const recoveredCount = await this.recoverStuckEvents(stuckTimeoutMinutes);
      if (recoveredCount > 0) {
        console.warn(`Recovered ${recoveredCount} stuck outbox events`);
      }
    } catch (error) {
      console.error('Error recovering stuck outbox events:', error);
    }
  }

  stopEventsRecoveryLoop() {
    if (this.recoveryTimer) {
      clearInterval(this.recoveryTimer);
      this.recoveryTimer = undefined;
    }
  }

  stopOutboxPublisher() {
    this.isStoppingOutboxPublisher = true;
  }

  private async recoverStuckEvents(stuckTimeoutMinutes = 5): Promise<number> {
    const result = await this.dbClient.execute(sql`
    UPDATE ${outboxEventsTable}
    SET status = ${OutboxEventsStatusEnum.PENDING}, updated_at = NOW()
    WHERE status = ${OutboxEventsStatusEnum.PROCESSING}
      AND updated_at < NOW() - (${stuckTimeoutMinutes} * INTERVAL '1 minute')
    RETURNING id;
  `);

    return result.rows.length;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
