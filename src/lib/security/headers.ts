import {
  assertNoPreviewFramingInProduction,
  isPreviewFramingAllowed,
} from './preview-framing';

export interface SecurityHeaderEntry {
  key: string;
  value: string;
}

export interface NextHeaderRule {
  source: string;
  headers: SecurityHeaderEntry[];
}

export interface BuildSecurityHeadersOptions {
  isDev?: boolean;
  isHttps?: boolean;
  supabaseUrl?: string;
  env?: Record<string, string | undefined>;
}

function extractOrigin(rawUrl: string | undefined): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed).origin;
  } catch {
    return null;
  }
}

export function buildContentSecurityPolicy(
  options: BuildSecurityHeadersOptions = {}
): string {
  const env = options.env ?? {};
  assertNoPreviewFramingInProduction(env);

  const isDev = options.isDev ?? env.NODE_ENV === 'development';
  const isHttps =
    options.isHttps ??
    (env.VERCEL === '1' ||
      (env.NEXT_PUBLIC_APP_URL?.trim().startsWith('https://') ?? false));

  const supabaseOrigin = extractOrigin(
    options.supabaseUrl ?? env.NEXT_PUBLIC_SUPABASE_URL
  );
  const framingAllowed = isPreviewFramingAllowed(env);

  const scriptSources = [
    "'self'",
    "'unsafe-inline'",
    ...(isDev ? ["'unsafe-eval'"] : []),
    'https://challenges.cloudflare.com',
  ];

  const customSupabaseWsOrigin =
    supabaseOrigin && !supabaseOrigin.endsWith('.supabase.co')
      ? supabaseOrigin.replace(/^http(s?):/, 'ws$1:')
      : null;

  const connectSources = [
    "'self'",
    'https://challenges.cloudflare.com',
    'https://*.supabase.co',
    'wss://*.supabase.co',
    ...(supabaseOrigin && !supabaseOrigin.endsWith('.supabase.co')
      ? [supabaseOrigin, ...(customSupabaseWsOrigin ? [customSupabaseWsOrigin] : [])]
      : []),
  ];

  const frameAncestorsDirective = framingAllowed
    ? "frame-ancestors 'self' https: http://localhost:* http://127.0.0.1:*"
    : "frame-ancestors 'none'";

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSources.join(' ')}`,
    "style-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connectSources.join(' ')}`,
    'frame-src https://challenges.cloudflare.com',
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    frameAncestorsDirective,
    ...(isHttps ? ['upgrade-insecure-requests'] : []),
  ];

  return directives.join('; ');
}

export function buildBaseSecurityHeaders(
  options: BuildSecurityHeadersOptions = {}
): SecurityHeaderEntry[] {
  const env = options.env ?? {};
  assertNoPreviewFramingInProduction(env);

  const isHttps =
    options.isHttps ??
    (env.VERCEL === '1' ||
      (env.NEXT_PUBLIC_APP_URL?.trim().startsWith('https://') ?? false));
  const framingAllowed = isPreviewFramingAllowed(env);

  const headers: SecurityHeaderEntry[] = [
    {
      key: 'Content-Security-Policy',
      value: buildContentSecurityPolicy({ ...options, isHttps, env }),
    },
    {
      key: 'Referrer-Policy',
      value: 'strict-origin-when-cross-origin',
    },
    {
      key: 'X-Content-Type-Options',
      value: 'nosniff',
    },
    ...(!framingAllowed
      ? [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
        ]
      : []),
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    },
  ];

  if (isHttps) {
    headers.push({
      key: 'Strict-Transport-Security',
      value: 'max-age=31536000; includeSubDomains',
    });
  }

  return headers;
}

export const NOINDEX_HEADER: SecurityHeaderEntry = {
  key: 'X-Robots-Tag',
  value: 'noindex, nofollow, noarchive',
};

export const NOINDEX_ROUTE_PATTERNS = [
  '/admin',
  '/admin/:path*',
  '/app/:path*',
  '/dashboard/:path*',
  '/leads/:path*',
  '/forms/:path*',
  '/settings/:path*',
  '/activity/:path*',
  '/onboarding/:path*',
  '/f/:path*',
  '/login',
  '/signup',
  '/auth/:path*',
  '/api/:path*',
] as const;

export function buildNextSecurityHeaders(
  options: BuildSecurityHeadersOptions = {}
): NextHeaderRule[] {
  const baseHeaders = buildBaseSecurityHeaders(options);

  return [
    {
      source: '/:path*',
      headers: baseHeaders,
    },
    ...NOINDEX_ROUTE_PATTERNS.map((source) => ({
      source,
      headers: [NOINDEX_HEADER],
    })),
  ];
}
