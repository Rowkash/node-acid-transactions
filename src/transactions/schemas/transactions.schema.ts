import {
  pgTable,
  uniqueIndex,
  uuid,
  pgEnum,
  decimal,
  text,
} from 'drizzle-orm/pg-core';

import { timestampsData } from '@/common/schemas/timestamps.schema';
import { usersTable } from '@/users/schemas/user.schema';

export enum TransactionStatusEnum {
  COMPLETED = 'completed',
  FAILED = 'failed',
  PENDING = 'pending',
}

export const transactionStatusPgEnum = pgEnum(
  'transactions_status',
  TransactionStatusEnum,
);

export const transactionsTable = pgTable(
  'transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    idempotencyKey: uuid('idempotency_key').notNull().unique(),
    fromUserId: uuid('from_user_id')
      .notNull()
      .references(() => usersTable.id),
    toUserId: uuid('to_user_id')
      .notNull()
      .references(() => usersTable.id),
    amount: decimal('amount', { precision: 12, scale: 2 }).notNull(),
    status: transactionStatusPgEnum()
      .default(TransactionStatusEnum.PENDING)
      .notNull(),
    failureReason: text('failure_reason'),
    ...timestampsData,
  },
  (table) => [uniqueIndex('idempotency_key_idx').on(table.idempotencyKey)],
);
