import { createHash, timingSafeEqual } from 'node:crypto';

function sha256Digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

/**
 * Constant-time string comparison safe against length and prefix timing side-channels.
 * Hashes both UTF-8 strings with SHA-256 into fixed 32-byte digests before comparing.
 */
export function safeEqual(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  return timingSafeEqual(sha256Digest(a), sha256Digest(b));
}
