import 'server-only';
import { safeEqual } from '@/lib/security/safe-equal';

export { safeEqual };

/**
 * Constant-time Bearer token check for cron/scheduler and internal worker endpoints.
 */
export function verifyCronBearerToken(
  authorizationHeader: string | null | undefined,
  expectedSecret: string | null | undefined
): boolean {
  if (!expectedSecret || expectedSecret.trim().length < 16) {
    return false;
  }
  if (!authorizationHeader) {
    return false;
  }

  const prefix = 'Bearer ';
  if (!authorizationHeader.startsWith(prefix)) {
    return false;
  }

  const providedToken = authorizationHeader.slice(prefix.length).trim();
  if (!providedToken) {
    return false;
  }

  return safeEqual(providedToken, expectedSecret.trim());
}
