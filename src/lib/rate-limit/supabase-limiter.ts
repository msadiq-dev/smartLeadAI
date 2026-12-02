import 'server-only';
import type { RateLimiter, RateLimitResult } from '@/lib/rate-limit/limiter';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Supabase table + RPC rate limiter backed by `request_rate_limits` and `hit_rate_limit`.
 * Implements the RateLimiter interface so backends can be swapped without changing callers.
 */
export class SupabaseRateLimiter implements RateLimiter {
  async check(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc('hit_rate_limit', {
      p_key: key,
      p_window_seconds: windowSeconds,
      p_max: limit,
    });

    if (error) {
      throw new Error(`Rate limit check failed: ${error.message}`);
    }

    if (typeof data !== 'boolean') {
      throw new Error('Rate limit RPC returned invalid response');
    }

    const windowMs = Math.max(1, windowSeconds) * 1000;
    const nextBoundaryMs = (Math.floor(Date.now() / windowMs) + 1) * windowMs;

    return {
      allowed: data,
      remaining: data ? 1 : 0,
      resetAtIso: new Date(nextBoundaryMs).toISOString(),
    };
  }
}
