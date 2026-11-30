import { eq, InferInsertModel, InferSelectModel } from 'drizzle-orm';
import {
  pgEnum,
  pgTable,
  uniqueIndex,
  uuid,
  varchar,
  jsonb,
} from 'drizzle-orm/pg-core';

import { timestampsData } from '@/common/schemas/timestamps.schema';
import { OutboxEventsStatusEnum } from '@/transactions/enums/outbox-events.enum';

export const outboxEventsStatusPgEnum = pgEnum(
  'outbox_events_status',
  OutboxEventsStatusEnum,
);

export const outboxEventsTable = pgTable(
  'outbox_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    aggregateType: varchar('aggregate_type', { length: 255 }).notNull(),
    aggregateId: varchar('aggregate_id', { length: 255 }).notNull(),
    eventType: varchar('event_type', { length: 255 }).notNull(),
    payload: jsonb('payload').notNull(),
    status: outboxEventsStatusPgEnum()
      .default(OutboxEventsStatusEnum.PENDING)
      .notNull(),
    ...timestampsData,
  },
  (table) => [
    uniqueIndex('outbox_events_status_pending_idx')
      .on(table.createdAt)
      .where(eq(table.status, OutboxEventsStatusEnum.PENDING)),
  ],
);

export type TOutboxEventsSchema = InferSelectModel<typeof outboxEventsTable>;
export type TOutboxEventsInsertSchema = InferInsertModel<
  typeof outboxEventsTable
>;
