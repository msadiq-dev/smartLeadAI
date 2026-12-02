import { logServerEvent } from '../observability/logger';

export function isProductionRuntimeEnv(
  env: Record<string, string | undefined> = {}
): boolean {
  return env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production';
}

export function isAllowPreviewFramingSet(
  env: Record<string, string | undefined> = {}
): boolean {
  return Boolean(env.ALLOW_PREVIEW_FRAMING && env.ALLOW_PREVIEW_FRAMING.trim().length > 0);
}

/**
 * Preview iframe framing is permitted ONLY when BOTH NODE_ENV !== 'production' AND
 * VERCEL_ENV !== 'production' AND ALLOW_PREVIEW_FRAMING === '1'.
 */
export function isPreviewFramingAllowed(
  env: Record<string, string | undefined> = {}
): boolean {
  if (isProductionRuntimeEnv(env)) {
    return false;
  }
  return env.ALLOW_PREVIEW_FRAMING?.trim() === '1';
}

/**
 * Fails closed when ALLOW_PREVIEW_FRAMING is set (non-empty) in any production runtime
 * (NODE_ENV === 'production' || VERCEL_ENV === 'production').
 */
export function assertNoPreviewFramingInProduction(
  env: Record<string, string | undefined> = {}
): void {
  if (isProductionRuntimeEnv(env) && isAllowPreviewFramingSet(env)) {
    logServerEvent('error', 'security.misconfig.allow_preview_framing_in_production', {
      nodeEnv: env.NODE_ENV ?? 'unset',
      vercelEnv: env.VERCEL_ENV ?? 'unset',
      detail: 'ALLOW_PREVIEW_FRAMING must never be set in a production runtime.',
    });
    throw new Error(
      'Invalid configuration: ALLOW_PREVIEW_FRAMING cannot be enabled in production (NODE_ENV=production or VERCEL_ENV=production).'
    );
  }
}
