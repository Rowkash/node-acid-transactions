import { and, eq, inArray, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';

import {
  transactionsTable,
  TransactionStatusEnum,
} from '@/transactions/schemas/transactions.schema';
import { usersTable } from '@/users/schemas/user.schema';
import { TCreateTransactionDto } from '@/transactions/dto/transaction-create.dto';
import { BadRequestException } from '@/common/errors/bad-request.exception';
import { ConflictRequestException } from '@/common/errors/conflict-request.exception';
import { NotFoundRequestException } from '@/common/errors/not-found-request.exception';
import { outboxEventsTable } from '@/transactions/schemas/outbox-events.schema';
import { AggregateTypeEnum } from '@/transactions/enums/outbox-events.enum';
import { OutboxEventsJobs } from '@/common/bull/enums/jobs.enums';

export interface IOutboxTransferEventPayload {
  transactionId: string;
  idempotencyKey: string;
  amount: string;
  fromAccountId: string;
  toAccountId: string;
}

export class TransactionsService {
  constructor(private readonly dbClient: NodePgDatabase) {}

  async create(data: TCreateTransactionDto) {
    if (data.fromUserId === data.toUserId) {
      throw new BadRequestException('Cannot transfer money to yourself.');
    }

    return await this.dbClient.transaction(
      async (tx) => {
        // Check existing transaction
        const existing = await this.isTransactionExist(tx, data);
        if (existing) return existing;
        // Check existing transaction

        // Check users and block with sorting to prevent deadlocks
        const orderedUserIds = [data.fromUserId, data.toUserId].sort();

        const users = await tx
          .select({ id: usersTable.id })
          .from(usersTable)
          .where(inArray(usersTable.id, orderedUserIds))
          .orderBy(usersTable.id)
          .for('update');

        const fromUser = users.find((u) => u.id === data.fromUserId);
        const toUser = users.find((u) => u.id === data.toUserId);

        if (!fromUser) {
          throw new NotFoundRequestException('Sender not found.');
        }

        if (!toUser) {
          throw new NotFoundRequestException('Receiver not found.');
        }
        // Check users and block with sorting to prevent deadlocks

        const [newTransaction] = await tx
          .insert(transactionsTable)
          .values({ ...data, status: TransactionStatusEnum.PENDING })
          .onConflictDoNothing({ target: transactionsTable.idempotencyKey })
          .returning();

        // Transfer money with checking
        // decrease Sender's amound
        const debited = await tx
          .update(usersTable)
          .set({
            balance: sql`${usersTable.balance} - ${data.amount}::numeric`,
          })
          .where(
            and(
              eq(usersTable.id, data.fromUserId),
              sql`${usersTable.balance} >= ${data.amount}::numeric`,
            ),
          )
          .returning({ id: usersTable.id });

        if (debited.length === 0) {
          throw new BadRequestException('Insufficient funds.');
        }

        // increase Receiver's amound
        await tx
          .update(usersTable)
          .set({
            balance: sql`${usersTable.balance} + ${data.amount}::numeric`,
          })
          .where(eq(usersTable.id, data.toUserId));
        // Transfer money with checking

        const [completedTransaction] = await tx
          .update(transactionsTable)
          .set({ status: TransactionStatusEnum.COMPLETED })
          .where(eq(transactionsTable.id, newTransaction.id))
          .returning();

        return completedTransaction;
      },
      {
        isolationLevel: 'read committed',
        accessMode: 'read write',
        deferrable: false,
      },
    );
  }

  async createAsync(data: TCreateTransactionDto) {
    if (data.fromUserId === data.toUserId) {
      throw new BadRequestException('Cannot transfer money to yourself.');
    }

    return await this.dbClient.transaction(async (tx) => {
      // Check existing transaction
      const existing = await this.isTransactionExist(tx, data);
      if (existing) return existing;
      // Check existing transaction

      // Check users
      const orderedUserIds = [data.fromUserId, data.toUserId].sort();

      const users = await tx
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(inArray(usersTable.id, orderedUserIds))
        .orderBy(usersTable.id);

      const fromUser = users.find((u) => u.id === data.fromUserId);
      if (!fromUser) {
        throw new NotFoundRequestException('Sender not found.');
      }

      const toUser = users.find((u) => u.id === data.toUserId);
      if (!toUser) {
        throw new NotFoundRequestException('Receiver not found.');
      }
      // Check users

      // create transaction and check again if double parallel request do it faster
      const [newTransaction] = await tx
        .insert(transactionsTable)
        .values({ ...data, status: TransactionStatusEnum.PENDING })
        .onConflictDoNothing({ target: transactionsTable.idempotencyKey })
        .returning();

      if (!newTransaction) {
        const [existing] = await tx
          .select()
          .from(transactionsTable)
          .where(eq(transactionsTable.idempotencyKey, data.idempotencyKey));

        const samePayload =
          existing.fromUserId === data.fromUserId &&
          existing.toUserId === data.toUserId &&
          this.normalizeDecimal(existing.amount) ===
            this.normalizeDecimal(data.amount);

        if (!samePayload) {
          throw new ConflictRequestException(
            'Idempotency key was already used with a different request.',
          );
        }
        return existing;
      }
      // create transaction and check again if double parallel request do it faster

      // create outbox event
      await tx.insert(outboxEventsTable).values({
        aggregateType: AggregateTypeEnum.TRANSFER,
        aggregateId: newTransaction.id,
        eventType: OutboxEventsJobs.MoneyTransferred,
        payload: {
          transactionId: newTransaction.id,
          idempotencyKey: newTransaction.idempotencyKey,
          amount: newTransaction.amount,
          fromAccountId: newTransaction.fromUserId,
          toAccountId: newTransaction.toUserId,
        },
      });
      // create outbox event

      return newTransaction;
    });
  }

  async isTransactionExist(
    db: Parameters<Parameters<typeof this.dbClient.transaction>[0]>[0],
    data: TCreateTransactionDto,
  ) {
    const [existing] = await db
      .select()
      .from(transactionsTable)
      .where(eq(transactionsTable.idempotencyKey, data.idempotencyKey));

    if (!existing) {
      return null;
    }

    const samePayload =
      existing.fromUserId === data.fromUserId &&
      existing.toUserId === data.toUserId &&
      this.normalizeDecimal(existing.amount) ===
        this.normalizeDecimal(data.amount);

    if (!samePayload) {
      throw new ConflictRequestException(
        'Idempotency key was already used with a different request.',
      );
    }

    return existing;
  }

  async transferFunds(data: IOutboxTransferEventPayload) {
    return await this.dbClient.transaction(
      async (tx) => {
        const [transaction] = await tx
          .select()
          .from(transactionsTable)
          .where(
            and(
              eq(transactionsTable.idempotencyKey, data.idempotencyKey),
              eq(transactionsTable.status, TransactionStatusEnum.PENDING),
            ),
          )
          .for('update');

        if (!transaction) return;

        // Block users with sorting to prevent deadlocks
        const orderedUserIds = [data.fromAccountId, data.toAccountId].sort();
        await tx
          .select({ id: usersTable.id })
          .from(usersTable)
          .where(inArray(usersTable.id, orderedUserIds))
          .orderBy(usersTable.id)
          .for('update');
        // Check users and block with sorting to prevent deadlocks

        // Transfer money with checking
        // decrease Sender's amound
        const debited = await tx
          .update(usersTable)
          .set({
            balance: sql`${usersTable.balance} - ${data.amount}::numeric`,
          })
          .where(
            and(
              eq(usersTable.id, data.fromAccountId),
              sql`${usersTable.balance} >= ${data.amount}::numeric`,
            ),
          )
          .returning({ id: usersTable.id });

        if (debited.length === 0) {
          const failureReason = 'INSUFFICIENT_FUNDS';

          await tx
            .update(transactionsTable)
            .set({
              status: TransactionStatusEnum.FAILED,
              failureReason,
              updatedAt: new Date(),
            })
            .where(eq(transactionsTable.id, transaction.id));

          return;
        }

        // increase Receiver's amound
        await tx
          .update(usersTable)
          .set({
            balance: sql`${usersTable.balance} + ${data.amount}::numeric`,
          })
          .where(eq(usersTable.id, data.toAccountId));
        // Transfer money with checking

        await tx
          .update(transactionsTable)
          .set({ status: TransactionStatusEnum.COMPLETED })
          .where(eq(transactionsTable.id, transaction.id))
          .returning();
      },
      {
        isolationLevel: 'read committed',
        accessMode: 'read write',
        deferrable: false,
      },
    );
  }

  private normalizeDecimal(val: string): string {
    const [intPart, decPart = ''] = val.split('.');
    const normalizedDec = decPart.padEnd(2, '0').slice(0, 2);
    return `${BigInt(intPart)}.${normalizedDec}`;
  }
}
