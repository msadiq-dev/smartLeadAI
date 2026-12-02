import 'server-only';
import { logServerEvent } from '@/lib/observability/logger';

export function isProductionRuntime(
  env: Record<string, string | undefined> = {}
): boolean {
  return env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production';
}

export function isE2eMockAiSet(
  env: Record<string, string | undefined> = {}
): boolean {
  return Boolean(env.E2E_MOCK_AI && env.E2E_MOCK_AI.trim().length > 0);
}

/**
 * E2E_MOCK_AI is permitted ONLY in local development or non-production preview/test runs
 * when BOTH NODE_ENV !== 'production' AND VERCEL_ENV !== 'production' AND E2E_MOCK_AI === '1'.
 */
export function isE2eMockAiAllowed(
  env: Record<string, string | undefined> = {}
): boolean {
  if (isProductionRuntime(env)) {
    return false;
  }
  return env.E2E_MOCK_AI?.trim() === '1';
}

/**
 * Fails closed when E2E_MOCK_AI is set (non-empty) in any production environment
 * (NODE_ENV === 'production' || VERCEL_ENV === 'production').
 */
export function assertNoE2eMockAiInProduction(
  env: Record<string, string | undefined> = {}
): void {
  if (isProductionRuntime(env) && isE2eMockAiSet(env)) {
    logServerEvent('error', 'security.misconfig.e2e_mock_ai_in_production', {
      nodeEnv: env.NODE_ENV ?? 'unset',
      vercelEnv: env.VERCEL_ENV ?? 'unset',
      detail: 'E2E_MOCK_AI must never be set in a production runtime.',
    });
    throw new Error(
      'Invalid configuration: E2E_MOCK_AI cannot be enabled in production (NODE_ENV=production or VERCEL_ENV=production).'
    );
  }
}
