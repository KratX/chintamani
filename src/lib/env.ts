import { z } from 'zod';

const emptyToUndefined = (val: unknown) =>
  typeof val === 'string' && val.trim() === '' ? undefined : val;

const optionalString = () => z.preprocess(emptyToUndefined, z.string().min(1).optional());

const booleanFlag = (defaultValue: boolean) =>
  z.preprocess((val) => {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') {
      const normalized = val.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') return true;
      if (normalized === 'false' || normalized === '0' || normalized === '') return false;
    }
    return defaultValue;
  }, z.boolean());

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    APP_URL: z.string().url().default('http://localhost:3000'),
    STORE_NAME: z.string().min(1).default('CHINTAMANI'),
    STORE_TIMEZONE: z.string().min(1).default('Asia/Kolkata'),
    STORE_CURRENCY: z.literal('INR').default('INR'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

    // Database (Google Cloud SQL for PostgreSQL via Auth Proxy)
    SQL_HOST: optionalString(),
    SQL_DB_NAME: optionalString(),
    SQL_USER: optionalString(),
    SQL_PASSWORD: optionalString(),
    SQL_ADMIN_USER: optionalString(),
    SQL_ADMIN_PASSWORD: optionalString(),

    // Auth & Private Owner Admin MFA
    BETTER_AUTH_SECRET: optionalString(),
    BETTER_AUTH_URL: optionalString(),
    GOOGLE_CLIENT_ID: optionalString(),
    GOOGLE_CLIENT_SECRET: optionalString(),
    OWNER_ADMIN_EMAIL: z.preprocess(emptyToUndefined, z.string().email().optional()),
    OWNER_ADMIN_PASSWORD: optionalString(),
    ADMIN_MFA_ISSUER: z.string().min(1).default('CHINTAMANI'),

    // Public Media (ImageKit) & Private Storage (Backblaze B2 S3)
    IMAGEKIT_PUBLIC_KEY: optionalString(),
    IMAGEKIT_PRIVATE_KEY: optionalString(),
    IMAGEKIT_URL_ENDPOINT: optionalString(),
    B2_S3_ENDPOINT: optionalString(),
    B2_S3_REGION: optionalString(),
    B2_BUCKET_NAME: optionalString(),
    B2_ACCESS_KEY_ID: optionalString(),
    B2_SECRET_ACCESS_KEY: optionalString(),

    // Kafka (Aiven Free via kafkajs)
    KAFKA_ENABLED: booleanFlag(false),
    KAFKA_BROKERS: optionalString(),
    KAFKA_SASL_USERNAME: optionalString(),
    KAFKA_SASL_PASSWORD: optionalString(),
    KAFKA_SSL_CA_BASE64: optionalString(),

    // Delayed Jobs & Rate Limiting (Upstash QStash + Upstash Redis Free)
    QSTASH_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    QSTASH_TOKEN: optionalString(),
    QSTASH_CURRENT_SIGNING_KEY: optionalString(),
    QSTASH_NEXT_SIGNING_KEY: optionalString(),
    UPSTASH_REDIS_REST_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    UPSTASH_REDIS_REST_TOKEN: optionalString(),

    // India Payments, Email, SMS & AI
    PAYMENT_PROVIDER: z.enum(['sandbox', 'razorpay', 'cashfree']).default('sandbox'),
    PAYMENT_KEY_ID: optionalString(),
    PAYMENT_KEY_SECRET: optionalString(),
    PAYMENT_WEBHOOK_SECRET: optionalString(),
    RESEND_API_KEY: optionalString(),
    EMAIL_FROM_ADDRESS: optionalString(),
    SMS_PROVIDER: z.enum(['mock', 'msg91', 'fast2sms']).default('mock'),
    SMS_API_KEY: optionalString(),
    SMS_DLT_ENTITY_ID: optionalString(),
    SMS_SENDER_ID: optionalString(),
    WHATSAPP_UTILITY_ENABLED: booleanFlag(false),
    GEMINI_API_KEY: optionalString(),
    AI_ENABLED: booleanFlag(false),
    AI_DAILY_BUDGET_MINOR: z.coerce.number().int().nonnegative().default(10000),
  })
  .superRefine((data, ctx) => {
    const hasRedisUrl = Boolean(data.UPSTASH_REDIS_REST_URL);
    const hasRedisToken = Boolean(data.UPSTASH_REDIS_REST_TOKEN);
    if (hasRedisUrl !== hasRedisToken) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasRedisUrl ? 'UPSTASH_REDIS_REST_TOKEN' : 'UPSTASH_REDIS_REST_URL'],
        message: 'UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must both be set together',
      });
    }

    if (data.APP_ENV === 'production') {
      if (!data.SQL_HOST || !data.SQL_DB_NAME || !data.SQL_USER || !data.SQL_PASSWORD) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SQL_HOST'],
          message: 'SQL_HOST, SQL_DB_NAME, SQL_USER, and SQL_PASSWORD are required when APP_ENV=production',
        });
      }
      if (!data.BETTER_AUTH_SECRET || data.BETTER_AUTH_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['BETTER_AUTH_SECRET'],
          message: 'BETTER_AUTH_SECRET (>= 32 chars) is required when APP_ENV=production',
        });
      }
      if (data.PAYMENT_PROVIDER === 'sandbox') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['PAYMENT_PROVIDER'],
          message: 'PAYMENT_PROVIDER cannot be sandbox when APP_ENV=production',
        });
      }
      if (data.SMS_PROVIDER === 'mock') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SMS_PROVIDER'],
          message: 'SMS_PROVIDER cannot be mock when APP_ENV=production',
        });
      }
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

export function isDatabaseConfigured(env: AppEnv): boolean {
  return Boolean(env.SQL_HOST && env.SQL_DB_NAME && env.SQL_USER && env.SQL_PASSWORD);
}

export function parseEnv(raw: Record<string, string | undefined>): AppEnv {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    // Only report invalid variable names and validation messages — never log values.
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return result.data;
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
