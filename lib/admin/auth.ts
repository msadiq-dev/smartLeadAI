import 'server-only';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export interface SuperAdminIdentity {
  userId: string;
  email: string | null;
  displayName: string | null;
}

// Verifies profiles.is_super_admin on the server and returns 404 for everyone else.
export async function requireSuperAdmin(): Promise<SuperAdminIdentity> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    notFound();
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('display_name, is_super_admin')
    .eq('id', user.id)
    .maybeSingle();

  if (error || profile?.is_super_admin !== true) {
    notFound();
  }

  return {
    userId: user.id,
    email: user.email ?? null,
    displayName: profile.display_name ?? null,
  };
}

// Non-throwing check for Server Actions under /admin.
export async function getSuperAdminSession(): Promise<SuperAdminIdentity | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name, is_super_admin')
    .eq('id', user.id)
    .maybeSingle();

  if (profile?.is_super_admin !== true) {
    return null;
  }

  return {
    userId: user.id,
    email: user.email ?? null,
    displayName: profile.display_name ?? null,
  };
}
