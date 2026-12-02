const DEFAULT_SAFE_PATH = '/dashboard';

/**
 * Validates post-auth redirect paths so open redirects (e.g. //evil.com, https://evil.com,
 * /\evil.com, or control characters) are always rejected.
 */
export function sanitizeNextPath(
  rawNext: string | null | undefined,
  fallback: string = DEFAULT_SAFE_PATH
): string {
  if (!rawNext || typeof rawNext !== 'string') {
    return fallback;
  }

  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/')) {
    return fallback;
  }

  // Reject protocol-relative URLs, backslashes, or encoded slash tricks
  if (
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    trimmed.includes('\\') ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, 'http://localhost');
    if (parsed.origin !== 'http://localhost') {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
