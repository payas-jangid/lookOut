import { z } from 'zod';

const DEV_JWT_FALLBACK = 'dev-only-change-me-in-production-32chars';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z
      .string()
      .min(1)
      .default('postgresql://lookout:lookout_dev@localhost:5433/lookout?schema=public'),
    REDIS_URL: z.string().min(1).default('redis://localhost:6380'),
    FEED_MODE: z.enum(['mock', 'live']).default('mock'),
    STORAGE_MODE: z.enum(['prisma', 'memory']).default('prisma'),
    CORS_ORIGIN: z.string().default('http://localhost:5173,http://127.0.0.1:5173'),
    JWT_SECRET: z.string().min(16).default(DEV_JWT_FALLBACK),
    POLL_TICK_MS: z.coerce.number().int().min(5000).max(3_600_000).default(30_000),
    RATE_LIMIT_WINDOW_SEC: z.coerce.number().int().min(1).max(3600).default(60),
    RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).max(100_000).default(120),
    RATE_LIMIT_INGEST_MAX: z.coerce.number().int().min(1).max(50_000).default(30),
    LLM_PROVIDER: z.enum(['none', 'openai_compatible', 'gemini']).default('none'),
    LLM_API_KEY: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.string().optional(),
    ),
    LLM_MODEL: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.string().optional(),
    ),
    LLM_BASE_URL: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.string().url().optional(),
    ),
  })
  .refine((cfg) => cfg.NODE_ENV !== 'production' || cfg.JWT_SECRET !== DEV_JWT_FALLBACK, {
    message: 'JWT_SECRET must be overridden in production',
    path: ['JWT_SECRET'],
  });

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return parsed.data;
}
