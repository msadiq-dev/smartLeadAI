const SUPABASE_FALLBACK_CONNECT = 'https://*.supabase.co wss://*.supabase.co';
const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';

/**
 * Extracts exact HTTP(S) and WebSocket origins for the configured Supabase URL.
 */
function resolveSupabaseConnectSources(supabaseUrl) {
  const sources = new Set(SUPABASE_FALLBACK_CONNECT.split(' '));
  const raw = typeof supabaseUrl === 'string' ? supabaseUrl.trim() : '';
  if (!raw) {
    return Array.from(sources);
  }

  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      sources.add(parsed.origin);
      const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      sources.add(`${wsProtocol}//${parsed.host}`);
    }
  } catch {
    // Ignore malformed build-time URL and fall back to wildcard *.supabase.co.
  }

  return Array.from(sources);
}

/**
 * Builds the Content-Security-Policy directive string.
 * Starts in report-only mode via next.config.mjs before switching to enforcing.
 */
export function buildCspHeader({
  supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
  isDev = process.env.NODE_ENV !== 'production',
  allowIframeEmbed = false,
} = {}) {
  const connectSources = [
    "'self'",
    ...resolveSupabaseConnectSources(supabaseUrl),
    TURNSTILE_ORIGIN,
  ];

  const scriptSources = [
    "'self'",
    // Required for Next.js App Router hydration scripts and JSON-LD script tags.
    "'unsafe-inline'",
    ...(isDev ? ["'unsafe-eval'"] : []),
    TURNSTILE_ORIGIN,
  ];

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    allowIframeEmbed
      ? "frame-ancestors 'self' https: http://localhost:* http://127.0.0.1:*"
      : "frame-ancestors 'self'",
    `script-src ${scriptSources.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob: https:",
    `connect-src ${connectSources.join(' ')}`,
    `frame-src 'self' ${TURNSTILE_ORIGIN}`,
  ];

  return directives.join('; ');
}
