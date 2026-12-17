import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const rawUrl = String(import.meta.env.VITE_SUPABASE_URL || '').trim();
const rawKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

const isValidConfig =
  rawUrl.startsWith('https://') &&
  !rawUrl.includes('SUA_URL_DO_SUPABASE') &&
  rawKey.length > 20 &&
  !rawKey.includes('SUA_ANON_KEY');

export const isSupabaseConfigured = isValidConfig;

export const supabase: SupabaseClient | null = isValidConfig
  ? createClient(rawUrl, rawKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    })
  : null;
