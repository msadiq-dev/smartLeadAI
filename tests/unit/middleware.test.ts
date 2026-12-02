import { describe, expect, it, vi } from 'vitest';
import { sanitizeNextPath } from '@/lib/security/redirect';
import {
  resolveMiddlewareNavigation,
  resolveUnconfiguredNavigation,
} from '@/lib/supabase/middleware';

describe('Middleware route protection and redirect safety', () => {
  it('redirects unauthenticated users from protected routes to /login with safe next', () => {
    expect(resolveMiddlewareNavigation('/dashboard', '', false)).toEqual({
      action: 'redirect',
      location: '/login?next=%2Fdashboard',
    });

    expect(resolveMiddlewareNavigation('/onboarding', '?step=1', false)).toEqual({
      action: 'redirect',
      location: '/login?next=%2Fonboarding%3Fstep%3D1',
    });

    expect(resolveMiddlewareNavigation('/leads/123', '', false)).toEqual({
      action: 'redirect',
      location: '/login?next=%2Fleads%2F123',
    });

    expect(resolveMiddlewareNavigation('/settings/workspace', '', false)).toEqual({
      action: 'redirect',
      location: '/login?next=%2Fsettings%2Fworkspace',
    });
  });

  it('allows unauthenticated access to marketing and auth pages', () => {
    expect(resolveMiddlewareNavigation('/', '', false)).toEqual({ action: 'next' });
    expect(resolveMiddlewareNavigation('/login', '', false)).toEqual({ action: 'next' });
    expect(resolveMiddlewareNavigation('/signup', '', false)).toEqual({ action: 'next' });
    expect(resolveMiddlewareNavigation('/verify-email', '', false)).toEqual({ action: 'next' });
    expect(resolveMiddlewareNavigation('/forgot-password', '', false)).toEqual({ action: 'next' });
  });

  it('redirects authenticated users away from /login and /signup to /dashboard', () => {
    expect(resolveMiddlewareNavigation('/login', '', true)).toEqual({
      action: 'redirect',
      location: '/dashboard',
    });
    expect(resolveMiddlewareNavigation('/signup', '', true)).toEqual({
      action: 'redirect',
      location: '/dashboard',
    });
  });

  it('allows authenticated users to access protected routes and marketing root', () => {
    expect(resolveMiddlewareNavigation('/dashboard', '', true)).toEqual({ action: 'next' });
    expect(resolveMiddlewareNavigation('/onboarding', '', true)).toEqual({ action: 'next' });
    expect(resolveMiddlewareNavigation('/', '', true)).toEqual({ action: 'next' });
  });

  it('blocks open-redirect payloads in sanitizeNextPath', () => {
    expect(sanitizeNextPath('//evil.com')).toBe('/dashboard');
    expect(sanitizeNextPath('https://evil.com/phish')).toBe('/dashboard');
    expect(sanitizeNextPath('/\\evil.com')).toBe('/dashboard');
    expect(sanitizeNextPath('javascript:alert(1)')).toBe('/dashboard');
    expect(sanitizeNextPath('/dashboard\r\nSet-Cookie: a=b')).toBe('/dashboard');
    expect(sanitizeNextPath('/onboarding?from=email')).toBe('/onboarding?from=email');
  });

  it('keeps protected routes fail-closed without exposing env var names while letting public routes render when env is not configured', () => {
    expect(resolveUnconfiguredNavigation('/')).toEqual({ action: 'next' });
    expect(resolveUnconfiguredNavigation('/login')).toEqual({ action: 'next' });
    const devDecision = resolveUnconfiguredNavigation('/dashboard', ['NEXT_PUBLIC_SUPABASE_URL'], {
      NODE_ENV: 'development',
    });
    expect(devDecision).toEqual({
      action: 'redirect',
      location: '/login',
    });

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const prodEnv of [{ NODE_ENV: 'production' }, { NODE_ENV: 'test', VERCEL_ENV: 'production' }]) {
      errSpy.mockClear();
      const prodDecision = resolveUnconfiguredNavigation(
        '/dashboard',
        ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'],
        prodEnv
      );
      expect(prodDecision).toEqual({
        action: 'redirect',
        location: '/login',
      });
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(String(errSpy.mock.calls[0]?.[0] ?? '')).toContain('NEXT_PUBLIC_SUPABASE_URL');
    }
    errSpy.mockRestore();
  });
});
