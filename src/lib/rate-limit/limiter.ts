export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtIso: string;
}

export interface RateLimiter {
  check(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult>;
}
