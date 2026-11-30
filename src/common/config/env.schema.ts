import { z as zod } from 'zod';

export enum NodeEnvEnum {
  PRODUCTION = 'production',
  DEVELOPMENT = 'development',
}

const appSchema = zod.object({
  NODE_ENV: zod.enum(NodeEnvEnum).default(NodeEnvEnum.DEVELOPMENT),
  APP_PORT: zod.coerce.number().default(3000),
});

const postgresSchema = zod.object({
  DATABASE_URL: zod.url(),
});

const redisSchema = zod.object({
  REDIS_URI: zod.url(),
});

const workersSchema = zod.object({
  TRANSFER_WORKER_CONCURRENCY: zod.coerce.number().min(1).default(5),
  TRANSFER_WORKER_RATE_LIMIT_MAX: zod.coerce.number().min(1).default(20),
  TRANSFER_WORKER_RATE_LIMIT_DURATION_MS: zod.coerce
    .number()
    .min(10)
    .default(1000),
});

export const envSchema = zod.object({
  ...appSchema.shape,
  ...postgresSchema.shape,
  ...redisSchema.shape,
  ...workersSchema.shape,
});

export type EnvConfig = zod.infer<typeof envSchema>;
