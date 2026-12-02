import { createBrowserClient } from '@supabase/ssr';
import { getPublicEnv, getPublicSupabaseKey } from '@/lib/env';

export function createClient() {
  const { NEXT_PUBLIC_SUPABASE_URL } = getPublicEnv();
  const publicSupabaseKey = getPublicSupabaseKey();
  return createBrowserClient(
    NEXT_PUBLIC_SUPABASE_URL,
    publicSupabaseKey
  );
}
