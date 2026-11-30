import { z as zod } from 'zod';
import { timestamp } from 'drizzle-orm/pg-core';

export const timestampsData = {
  updatedAt: timestamp('updated_at').defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
};

export const TimeStampsSchema = zod.object({
  createdAt: zod.date(),
  updatedAt: zod.date(),
});
