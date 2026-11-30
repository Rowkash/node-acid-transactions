// import { pgTable, jsonb, integer, pgEnum, uuid } from 'drizzle-orm/pg-core';
// import { transactionsTable } from '@/transactions/schemas/transactions.schema';
// import { timestampsData } from '@/common/schemas/timestamps.schema';
//
// export enum IdempotencyStatusEnum {
//   PROCESSING = 'PROCESSING',
//   COMPLETED = 'COMPLETED',
//   FAILED = 'FAILED',
// }
//
// export const idempotencyStatusPgEnum = pgEnum(
//   'idempotency_status',
//   IdempotencyStatusEnum,
// );
//
// export const idempotencyKeysTable = pgTable('idempotency_keys', {
//   key: uuid('key').primaryKey().notNull(),
//   status: idempotencyStatusPgEnum('status').notNull(),
//   statusCode: integer('status_code'),
//   responseBody: jsonb('response_body'),
//   transactionId: uuid('transaction_id').references(() => transactionsTable.id),
//   ...timestampsData,
// });
