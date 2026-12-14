import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  SUPABASE_URL: z.string().default(''),
  SUPABASE_PUBLISHABLE_KEY: z.string().default(''),
  SUPABASE_ANON_KEY: z.string().default(''),
  SUPABASE_SECRET_KEY: z.string().default(''),
  SUPABASE_SERVICE_ROLE_KEY: z.string().default(''),
  SUPABASE_STORAGE_BUCKET: z.string().default('screenshots'),
  ENCRYPTION_KEY: z.string().min(32).default('0123456789abcdef0123456789abcdef'),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  REDIS_URL: z.string().optional(),
  PLAYWRIGHT_HEADLESS: z.string().default('true'),
  PLAYWRIGHT_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  MAX_PAGES_TO_ANALYZE: z.coerce.number().int().positive().default(8),
  ALLOW_LOCALHOST_TARGET: z.string().default('false')
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Environment validation failed');
}

const supabasePublishableKey = parsed.data.SUPABASE_PUBLISHABLE_KEY || parsed.data.SUPABASE_ANON_KEY;
const supabaseSecretKey = parsed.data.SUPABASE_SECRET_KEY || parsed.data.SUPABASE_SERVICE_ROLE_KEY;

export const env = {
  ...parsed.data,
  supabasePublishableKey,
  supabaseSecretKey,
  isProduction: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
  playwrightHeadless: parsed.data.PLAYWRIGHT_HEADLESS !== 'false',
  allowLocalhostTarget: parsed.data.ALLOW_LOCALHOST_TARGET === 'true'
};

if (env.isProduction) {
  if (!env.SUPABASE_URL || !env.supabasePublishableKey) {
    throw new Error('FATAL: SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are required in production');
  }
  if (env.ENCRYPTION_KEY === '0123456789abcdef0123456789abcdef') {
    throw new Error('FATAL: Default ENCRYPTION_KEY cannot be used in production');
  }
}
