import 'server-only';
import { notFound } from 'next/navigation';
import { isPublicEnvConfigured } from '@/lib/env';
import { getAuthenticatedUser } from '@/lib/supabase/server';

export interface PlatformAdminSession {
  userId: string;
  email: string | null;
}

export interface PlatformAdminAuthClient {
  rpc: (fn: string) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
}

export interface VerifyPlatformAdminDeps {
  isConfigured?: () => boolean;
  getAuth?: () => Promise<{
    supabase: PlatformAdminAuthClient;
    user: { id: string; email?: string | null } | null;
  }>;
}

export type PlatformAdminCheckResult =
  | { ok: true; session: PlatformAdminSession }
  | {
      ok: false;
      reason: 'unconfigured' | 'unauthenticated' | 'not_platform_admin' | 'rpc_error';
    };

/**
 * Server-side verification that the current authenticated session user exists in
 * `public.platform_admins` via the `is_platform_admin()` SECURITY DEFINER RPC.
 * Fails closed on any missing configuration, missing session, RPC error, or non-true result.
 */
export async function verifyPlatformAdminAccess(
  deps: VerifyPlatformAdminDeps = {}
): Promise<PlatformAdminCheckResult> {
  const isConfigured = deps.isConfigured ?? isPublicEnvConfigured;
  if (!isConfigured()) {
    return { ok: false, reason: 'unconfigured' };
  }

  const getAuth = deps.getAuth ?? getAuthenticatedUser;
  const { supabase, user } = await getAuth();
  if (!user) {
    return { ok: false, reason: 'unauthenticated' };
  }

  const { data: isAdmin, error } = await supabase.rpc('is_platform_admin');
  if (error) {
    return { ok: false, reason: 'rpc_error' };
  }

  if (isAdmin !== true) {
    return { ok: false, reason: 'not_platform_admin' };
  }

  return {
    ok: true,
    session: {
      userId: user.id,
      email: user.email ?? null,
    },
  };
}

/**
 * Page & layout guard for `/admin/**`: returns 404 for unauthenticated visitors
 * and non-platform-admin users.
 */
export async function requirePlatformAdminOrNotFound(
  deps: VerifyPlatformAdminDeps = {}
): Promise<PlatformAdminSession> {
  const result = await verifyPlatformAdminAccess(deps);
  if (!result.ok) {
    notFound();
  }
  return result.session;
}
