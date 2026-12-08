import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database } from '@/lib/database.types';

const PROTECTED_PREFIXES = ['/app', '/admin'];
const AUTH_GUEST_ONLY_PATHS = ['/login', '/signup'];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function isGuestOnlyAuthPath(pathname: string): boolean {
  return AUTH_GUEST_ONLY_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );
}

function buildForwardedRequest(request: NextRequest): NextRequest | { headers: Headers } {
  const { pathname, searchParams } = request.nextUrl;
  const isDynamicLocalizedRoute =
    pathname.startsWith('/f/') || pathname === '/unsubscribe';

  if (isDynamicLocalizedRoute && searchParams.get('lang')?.toLowerCase() === 'ur') {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-smartlead-lang', 'ur');
    return { headers: requestHeaders };
  }

  return request;
}

export async function middleware(request: NextRequest) {
  const forwardedRequest = buildForwardedRequest(request);
  let supabaseResponse = NextResponse.next({
    request: forwardedRequest,
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const { pathname, search } = request.nextUrl;

  // Allow local preview before Supabase env vars are configured while keeping protected routes locked.
  if (!supabaseUrl || !supabaseAnonKey) {
    if (isProtectedPath(pathname)) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      loginUrl.searchParams.set('next', `${pathname}${search}`);
      return NextResponse.redirect(loginUrl);
    }
    return supabaseResponse;
  }

  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({
          request: forwardedRequest,
        });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  // Always call getUser() on the server so Supabase revalidates the session token.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && isProtectedPath(pathname)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('next', `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (user && isGuestOnlyAuthPath(pathname)) {
    const appUrl = request.nextUrl.clone();
    appUrl.pathname = '/app';
    appUrl.search = '';
    return NextResponse.redirect(appUrl);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    // Skip Next.js internals and static/image assets so middleware only runs on dynamic routes.
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
