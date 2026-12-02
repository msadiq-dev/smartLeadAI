import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getPublicEnv, getPublicSupabaseKey } from '@/lib/env';

export async function createClient() {
  const cookieStore = await cookies();
  const { NEXT_PUBLIC_SUPABASE_URL } = getPublicEnv();
  const publicSupabaseKey = getPublicSupabaseKey();

  return createServerClient(
    NEXT_PUBLIC_SUPABASE_URL,
    publicSupabaseKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Expected when called from a Server Component during render;
            // middleware handles session cookie refreshes.
          }
        },
      },
    }
  );
}

/**
 * Always revalidates the user via Supabase Auth (getUser, never getSession).
 */
export async function getAuthenticatedUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { supabase, user: null };
  }

  return { supabase, user };
}
