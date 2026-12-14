import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { env } from './env';
import { AppError } from '../utils/appError';

export type DbClient = SupabaseClient;

let adminClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(env.SUPABASE_URL && env.supabasePublishableKey);
}

export function hasSupabaseAdmin(): boolean {
  return Boolean(env.SUPABASE_URL && env.supabaseSecretKey);
}

export function createSupabaseAnonClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new AppError(
      'Supabase is not configured. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env.',
      503,
      'SUPABASE_NOT_CONFIGURED'
    );
  }
  return createClient(env.SUPABASE_URL, env.supabasePublishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  });
}

export function createSupabaseUserClient(accessToken: string): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new AppError(
      'Supabase is not configured. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env.',
      503,
      'SUPABASE_NOT_CONFIGURED'
    );
  }
  return createClient(env.SUPABASE_URL, env.supabasePublishableKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  });
}

export function getSupabaseAdminClient(): SupabaseClient {
  if (!hasSupabaseAdmin()) {
    throw new AppError(
      'Supabase admin secret key is not configured. Set SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) in .env.',
      503,
      'SUPABASE_ADMIN_NOT_CONFIGURED'
    );
  }
  if (!adminClient) {
    adminClient = createClient(env.SUPABASE_URL, env.supabaseSecretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      }
    });
  }
  return adminClient;
}

export async function checkSupabaseReadiness(): Promise<{ connected: boolean; detail?: string }> {
  if (!isSupabaseConfigured()) {
    return { connected: false, detail: 'SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY missing' };
  }
  try {
    const client = hasSupabaseAdmin() ? getSupabaseAdminClient() : createSupabaseAnonClient();
    const { error } = await client.auth.getSession();
    if (error) {
      return { connected: false, detail: error.message };
    }
    return { connected: true };
  } catch (err) {
    return { connected: false, detail: err instanceof Error ? err.message : 'Supabase check failed' };
  }
}
