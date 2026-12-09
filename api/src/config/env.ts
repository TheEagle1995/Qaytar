import { z } from 'zod';

const bool = z
  .union([z.boolean(), z.string()])
  .transform((v) => v === true || v === 'true' || v === '1');

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(3000),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_TTL_SEC: z.coerce.number().int().positive().default(900),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),
  ADMIN_PHONES: z
    .string()
    .default('')
    .transform((s) => s.split(',').map((p) => p.trim()).filter(Boolean)),
  SMS_PROVIDER: z.enum(['console', 'eskiz']).default('console'),
  ESKIZ_EMAIL: z.string().optional(),
  ESKIZ_PASSWORD: z.string().optional(),
  ESKIZ_FROM: z.string().default('4546'),
  OTP_DEV_ECHO: bool.default(false),
  UPLOAD_DIR: z.string().default('./uploads'),
  CORS_ORIGINS: z.string().default('*'),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${msg}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.OTP_DEV_ECHO) {
    throw new Error('OTP_DEV_ECHO must be false in production');
  }
  if (parsed.data.SMS_PROVIDER === 'eskiz' && (!parsed.data.ESKIZ_EMAIL || !parsed.data.ESKIZ_PASSWORD)) {
    throw new Error('ESKIZ_EMAIL and ESKIZ_PASSWORD are required when SMS_PROVIDER=eskiz');
  }
  return parsed.data;
}
