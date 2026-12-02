import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { getServerCoreEnv } from '@/lib/env.server';

/**
 * Privileged service-role client. NEVER import in client components or expose to the browser.
 * Reserved strictly for public intake, cron jobs, and server-side system writes.
 */
export function createAdminClient() {
  const { NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = getServerCoreEnv();

  return createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
