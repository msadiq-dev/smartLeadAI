// Strict origin and CORS evaluation for public form intake:
// same-origin by default, plus explicit origins from public_forms.allowed_origins.

export function normalizeOrigin(
  value: string | null | undefined
): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export interface RequestOriginSources {
  nextUrlOrigin?: string | null;
  host?: string | null;
  forwardedHost?: string | null;
  forwardedProto?: string | null;
  siteUrl?: string | null;
}

export function getRequestSiteOrigins(
  sources: RequestOriginSources
): Set<string> {
  const origins = new Set<string>();

  const nextOrigin = normalizeOrigin(sources.nextUrlOrigin);
  if (nextOrigin) {
    origins.add(nextOrigin);
  }

  const siteOrigin = normalizeOrigin(sources.siteUrl);
  if (siteOrigin) {
    origins.add(siteOrigin);
  }

  const rawHost = (sources.forwardedHost || sources.host || '')
    .split(',')[0]
    ?.trim();
  if (rawHost && /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(rawHost)) {
    const rawProto = sources.forwardedProto?.split(',')[0]?.trim();
    const isLocalHost =
      rawHost.startsWith('localhost') || rawHost.startsWith('127.0.0.1');
    const proto = rawProto === 'http' || rawProto === 'https'
      ? rawProto
      : isLocalHost
        ? 'http'
        : 'https';
    const derived = normalizeOrigin(`${proto}://${rawHost}`);
    if (derived) {
      origins.add(derived);
    }
  }

  return origins;
}

export interface CorsEvaluation {
  allowed: boolean;
  isCrossOrigin: boolean;
  allowOriginHeader: string | null;
}

export function evaluateCors(
  originHeader: string | null,
  sameOrigins: Set<string>,
  allowedFormOrigins: string[] | null | undefined
): CorsEvaluation {
  if (!originHeader) {
    return {
      allowed: true,
      isCrossOrigin: false,
      allowOriginHeader: null,
    };
  }

  const requestOrigin = normalizeOrigin(originHeader);
  if (!requestOrigin) {
    return {
      allowed: false,
      isCrossOrigin: true,
      allowOriginHeader: null,
    };
  }

  if (sameOrigins.has(requestOrigin)) {
    return {
      allowed: true,
      isCrossOrigin: false,
      allowOriginHeader: requestOrigin,
    };
  }

  const normalizedAllowlist = new Set<string>();
  if (Array.isArray(allowedFormOrigins)) {
    for (const entry of allowedFormOrigins) {
      const normalized = normalizeOrigin(entry);
      if (normalized) {
        normalizedAllowlist.add(normalized);
      }
    }
  }

  if (normalizedAllowlist.has(requestOrigin)) {
    return {
      allowed: true,
      isCrossOrigin: true,
      allowOriginHeader: requestOrigin,
    };
  }

  return {
    allowed: false,
    isCrossOrigin: true,
    allowOriginHeader: null,
  };
}

export function buildCorsHeaders(
  allowOriginHeader: string | null
): Record<string, string> {
  const headers: Record<string, string> = {
    Vary: 'Origin',
  };

  if (allowOriginHeader) {
    headers['Access-Control-Allow-Origin'] = allowOriginHeader;
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
  }

  return headers;
}
