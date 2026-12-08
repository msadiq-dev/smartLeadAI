import 'server-only';
import crypto from 'node:crypto';
import { z } from 'zod';

const uuidSchema = z.string().uuid();
const emailSchema = z.string().trim().email().max(254);

function getUnsubscribeSecret(): string {
  const secret = process.env.UNSUBSCRIBE_SECRET?.trim() ?? '';
  if (!secret || secret.length < 16) {
    throw new Error(
      'UNSUBSCRIBE_SECRET must be set (at least 16 characters) to sign unsubscribe links.'
    );
  }
  return secret;
}

function signPayload(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
}

// Format: base64url(tenantId + '.' + email + '.' + HMAC-SHA256)
export function createUnsubscribeToken(tenantId: string, email: string): string {
  const validTenant = uuidSchema.parse(tenantId);
  const normalizedEmail = emailSchema.parse(email).toLowerCase();
  const secret = getUnsubscribeSecret();

  const payload = `${validTenant}.${normalizedEmail}`;
  const signature = signPayload(payload, secret);

  return Buffer.from(`${payload}.${signature}`, 'utf8').toString('base64url');
}

export function verifyUnsubscribeToken(
  token: string
): { tenantId: string; email: string } | null {
  const trimmed = token.trim();
  if (!trimmed || trimmed.length > 1024) {
    return null;
  }

  let secret: string;
  try {
    secret = getUnsubscribeSecret();
  } catch {
    return null;
  }

  let decoded: string;
  try {
    decoded = Buffer.from(trimmed, 'base64url').toString('utf8');
  } catch {
    return null;
  }

  // Split at first dot (after tenant UUID) and last dot (before hex HMAC) so emails containing dots parse cleanly.
  const firstDot = decoded.indexOf('.');
  const lastDot = decoded.lastIndexOf('.');
  if (firstDot <= 0 || lastDot <= firstDot + 1) {
    return null;
  }

  const rawTenantId = decoded.slice(0, firstDot);
  const rawEmail = decoded.slice(firstDot + 1, lastDot);
  const providedSig = decoded.slice(lastDot + 1);

  const parsedTenant = uuidSchema.safeParse(rawTenantId);
  const parsedEmail = emailSchema.safeParse(rawEmail);
  if (!parsedTenant.success || !parsedEmail.success) {
    return null;
  }

  const normalizedEmail = parsedEmail.data.toLowerCase();
  const expectedSig = signPayload(
    `${parsedTenant.data}.${normalizedEmail}`,
    secret
  );

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }

  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  return {
    tenantId: parsedTenant.data,
    email: normalizedEmail,
  };
}

export function buildUnsubscribeUrl(tenantId: string, email: string): string {
  const token = createUnsubscribeToken(tenantId, email);
  const rawSiteUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'http://localhost:3000';
  const baseUrl = rawSiteUrl.replace(/\/+$/, '');
  return `${baseUrl}/api/email/unsubscribe?t=${encodeURIComponent(token)}`;
}
