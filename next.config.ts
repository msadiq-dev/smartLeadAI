import type { NextConfig } from 'next';

interface SecurityHeaderEntry {
  key: string;
  value: string;
}

interface NextHeaderRule {
  source: string;
  headers: SecurityHeaderEntry[];
}

const NOINDEX_HEADER: SecurityHeaderEntry = {
  key: 'X-Robots-Tag',
  value: 'noindex, nofollow, noarchive',
};

const NOINDEX_ROUTE_PATTERNS = [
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

function isProductionRuntimeEnv(env: Record<string, string | undefined>): boolean {
  return env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production';
}

function isPreviewFramingAllowed(env: Record<string, string | undefined>): boolean {
  if (isProductionRuntimeEnv(env)) {
    return false;
  }
  return env.ALLOW_PREVIEW_FRAMING?.trim() === '1';
}

function assertNoPreviewFramingInProduction(
  env: Record<string, string | undefined>
): void {
  const hasAllowPreviewFraming = Boolean(
    env.ALLOW_PREVIEW_FRAMING && env.ALLOW_PREVIEW_FRAMING.trim().length > 0
  );
  if (isProductionRuntimeEnv(env) && hasAllowPreviewFraming) {
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'error',
        event: 'security.misconfig.allow_preview_framing_in_production',
        nodeEnv: env.NODE_ENV ?? 'unset',
        vercelEnv: env.VERCEL_ENV ?? 'unset',
        detail: 'ALLOW_PREVIEW_FRAMING must never be set in a production runtime.',
      })
    );
    throw new Error(
      'Invalid configuration: ALLOW_PREVIEW_FRAMING cannot be enabled in production (NODE_ENV=production or VERCEL_ENV=production).'
    );
  }
}

function normalizeConfigEnvValue(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  let v = raw.trim();
  if (
    v.length >= 2 &&
    ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
  ) {
    v = v.slice(1, -1).trim();
  }
  return v.length > 0 ? v : undefined;
}

function assertNoSecretInPublicEnvAtBuild(env: Record<string, string | undefined>): void {
  const secretPrefix = ['sb', 'secret', ''].join('_');
  const serviceRole = ['service', 'role'].join('_');

  for (const key of Object.keys(env)) {
    if (!key.startsWith('NEXT_PUBLIC_')) continue;
    const val = normalizeConfigEnvValue(env[key]);
    if (!val) continue;

    let isServiceRoleJwt = false;
    if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]*)?$/.test(val)) {
      try {
        const segment = val.split('.')[1];
        const json = Buffer.from(segment, 'base64url').toString('utf8');
        const payload = JSON.parse(json) as Record<string, unknown>;
        isServiceRoleJwt =
          typeof payload?.role === 'string' && payload.role.toLowerCase() === serviceRole;
      } catch {
        isServiceRoleJwt = false;
      }
    }

    if (val.startsWith(secretPrefix) || isServiceRoleJwt) {
      throw new Error(`SECURITY: a secret key was found in a NEXT_PUBLIC_ variable (${key})`);
    }
  }
}

assertNoSecretInPublicEnvAtBuild(process.env);

function extractOrigin(rawUrl: string | undefined): string | null {
  const trimmed = normalizeConfigEnvValue(rawUrl);
  if (!trimmed) return null;
  try {
    return new URL(trimmed).origin;
  } catch {
    return null;
  }
}

function buildSecurityHeadersFromEnv(
  env: Record<string, string | undefined>
): NextHeaderRule[] {
  assertNoPreviewFramingInProduction(env);

  const isDev = env.NODE_ENV === 'development';
  const appUrlNormalized = normalizeConfigEnvValue(env.NEXT_PUBLIC_APP_URL) ?? '';
  const isHttps =
    env.VERCEL === '1' ||
    appUrlNormalized.startsWith('https://');
  const supabaseOrigin = extractOrigin(env.NEXT_PUBLIC_SUPABASE_URL);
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

  const csp = [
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
  ].join('; ');

  const baseHeaders: SecurityHeaderEntry[] = [
    {
      key: 'Content-Security-Policy',
      value: csp,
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
    ...(isHttps
      ? [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains',
          },
        ]
      : []),
  ];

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

const nextConfig: NextConfig = {
  devIndicators: false,
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return buildSecurityHeadersFromEnv(process.env);
  },
};

export default nextConfig;
