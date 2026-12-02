/**
 * Extracts the client IP strictly from platform-provided request headers.
 *
 * Security note: `x-forwarded-for` is ONLY trustworthy when deployed behind Vercel's
 * edge proxy (which overwrites/appends the true peer IP). Outside Vercel or behind
 * untrusted proxies, `x-forwarded-for` can be spoofed by clients. Therefore, we prefer
 * Vercel's dedicated `x-vercel-forwarded-for` header first, then `x-forwarded-for`,
 * then `x-real-ip`.
 *
 * NEVER read client IP from the JSON request body, query string, or any
 * client-controlled payload field, as those are trivially spoofed to bypass
 * rate limiting.
 */
export function extractTrustedClientIp(headers: Headers): string {
  const vercelForwarded = headers.get('x-vercel-forwarded-for');
  if (vercelForwarded) {
    const first = vercelForwarded.split(',')[0]?.trim();
    if (first) return first;
  }

  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }

  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;

  return 'unknown';
}
