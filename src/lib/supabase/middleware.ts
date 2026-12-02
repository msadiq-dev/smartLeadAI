import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import {
  getMissingPublicEnvVars,
  getPublicEnv,
  getPublicSupabaseKey,
  isProductionRuntime,
  isPublicEnvConfigured,
} from '@/lib/env';
import { logServerEvent } from '@/lib/observability/logger';
import { sanitizeNextPath } from '@/lib/security/redirect';

const PROTECTED_PREFIXES = [
  '/app',
  '/dashboard',
  '/onboarding',
  '/leads',
  '/forms',
  '/settings',
  '/activity',
];

const AUTH_GUEST_ONLY_PATHS = ['/login', '/signup'];

export function isProtectedAppPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function isGuestOnlyAuthPath(pathname: string): boolean {
  return AUTH_GUEST_ONLY_PATHS.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export type MiddlewareDecision =
  | { action: 'next' }
  | { action: 'redirect'; location: string };

/**
 * Pure routing decision function so middleware redirect logic is deterministic and unit-tested.
 */
export function resolveMiddlewareNavigation(
  pathname: string,
  search: string,
  isAuthenticated: boolean
): MiddlewareDecision {
  if (!isAuthenticated && isProtectedAppPath(pathname)) {
    const safeNext = sanitizeNextPath(`${pathname}${search}`, '/dashboard');
    return {
      action: 'redirect',
      location: `/login?next=${encodeURIComponent(safeNext)}`,
    };
  }

  if (isAuthenticated && isGuestOnlyAuthPath(pathname)) {
    return {
      action: 'redirect',
      location: '/dashboard',
    };
  }

  return { action: 'next' };
}

/**
 * Fail-closed handling when public Supabase env vars have not been configured yet:
 * - Protected routes block access and redirect to /login without exposing variable names
 *   or values in the browser URL or UI.
 * - In production, logs missing variable NAMES (never values) to the server log.
 */
export function resolveUnconfiguredNavigation(
  pathname: string,
  missingVars: string[] = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_APP_URL'],
  envRecord?: Record<string, string | undefined>
): MiddlewareDecision {
  if (isProtectedAppPath(pathname)) {
    if (isProductionRuntime(envRecord)) {
      logServerEvent('error', 'env.setup.missing_public_in_production', {
        pathname,
        missingVars,
      });
    }

    return {
      action: 'redirect',
      location: '/login',
    };
  }
  return { action: 'next' };
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  if (!isPublicEnvConfigured()) {
    const unconfiguredDecision = resolveUnconfiguredNavigation(
      request.nextUrl.pathname,
      getMissingPublicEnvVars()
    );
    if (unconfiguredDecision.action === 'redirect') {
      return NextResponse.redirect(new URL(unconfiguredDecision.location, request.url));
    }
    return response;
  }

  const { NEXT_PUBLIC_SUPABASE_URL } = getPublicEnv();
  const publicSupabaseKey = getPublicSupabaseKey();

  const supabase = createServerClient(
    NEXT_PUBLIC_SUPABASE_URL,
    publicSupabaseKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  // IMPORTANT: Always use getUser() so the JWT is verified with Supabase Auth.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const decision = resolveMiddlewareNavigation(
    request.nextUrl.pathname,
    request.nextUrl.search,
    Boolean(user)
  );

  if (decision.action === 'redirect') {
    const redirectUrl = new URL(decision.location, request.url);
    const redirectResponse = NextResponse.redirect(redirectUrl);
    // Preserve refreshed auth cookies if any were issued
    response.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie);
    });
    return redirectResponse;
  }

  return response;
}
