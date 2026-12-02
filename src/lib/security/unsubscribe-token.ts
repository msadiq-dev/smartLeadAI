import 'server-only';
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { getUnsubscribeTokenSecret } from '@/lib/env.server';
import { safeEqual } from '@/lib/security/safe-equal';

const DEFAULT_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const MIN_TTL_SECONDS = 60;
const MAX_TTL_SECONDS = 365 * 24 * 60 * 60;
const MIN_SECRET_LENGTH = 16;

const signInputSchema = z.object({
  tenantId: z.string().uuid(),
  leadId: z.string().uuid(),
  email: z.string().trim().email().max(254).nullable().optional(),
  ttlSeconds: z.number().int().min(MIN_TTL_SECONDS).max(MAX_TTL_SECONDS).optional(),
  nowMs: z.number().finite().optional(),
});

const tokenPayloadSchema = z.object({
  v: z.literal(1),
  tid: z.string().uuid(),
  lid: z.string().uuid(),
  em: z.string().trim().email().max(254).optional(),
  iat: z.number().int().nonnegative(),
  exp: z.number().int().positive(),
});

export interface SignUnsubscribeTokenInput {
  tenantId: string;
  leadId: string;
  email?: string | null;
  ttlSeconds?: number;
  nowMs?: number;
}

export interface VerifiedUnsubscribeTokenPayload {
  tenantId: string;
  leadId: string;
  email: string | null;
  issuedAt: number;
  expiresAt: number;
}

export type UnsubscribeTokenVerificationResult =
  | { valid: true; payload: VerifiedUnsubscribeTokenPayload }
  | {
      valid: false;
      reason:
        | 'unconfigured'
        | 'invalid_format'
        | 'invalid_signature'
        | 'invalid_payload'
        | 'expired';
    };

function resolveSigningSecret(secretOverride?: string): string | null {
  const candidate = secretOverride ?? (() => {
    try {
      return getUnsubscribeTokenSecret();
    } catch {
      return null;
    }
  })();

  if (!candidate || candidate.trim().length < MIN_SECRET_LENGTH) {
    return null;
  }
  return candidate.trim();
}

function computeSignature(encodedPayload: string, secret: string): string {
  return createHmac('sha256', secret).update(encodedPayload, 'utf8').digest('base64url');
}

/**
 * Signs an HMAC-SHA256 one-click unsubscribe token containing tenantId, leadId,
 * optional normalized email, issued-at, and expiration timestamps.
 */
export function signUnsubscribeToken(
  input: SignUnsubscribeTokenInput,
  secretOverride?: string
): string {
  const secret = resolveSigningSecret(secretOverride);
  if (!secret) {
    throw new Error('Unsubscribe token signing secret is not configured.');
  }

  const parsed = signInputSchema.parse(input);
  const nowSeconds = Math.floor((parsed.nowMs ?? Date.now()) / 1000);
  const ttl = parsed.ttlSeconds ?? DEFAULT_TTL_SECONDS;

  const claims: z.infer<typeof tokenPayloadSchema> = {
    v: 1,
    tid: parsed.tenantId,
    lid: parsed.leadId,
    ...(parsed.email ? { em: parsed.email.trim().toLowerCase() } : {}),
    iat: nowSeconds,
    exp: nowSeconds + ttl,
  };

  const encodedPayload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const signature = computeSignature(encodedPayload, secret);
  return `${encodedPayload}.${signature}`;
}

/**
 * Verifies signature in constant time and checks token expiration.
 * Never throws on tampered, malformed, or expired tokens.
 */
export function verifyUnsubscribeToken(
  token: string,
  options?: { secret?: string; nowMs?: number }
): UnsubscribeTokenVerificationResult {
  const secret = resolveSigningSecret(options?.secret);
  if (!secret) {
    return { valid: false, reason: 'unconfigured' };
  }

  if (typeof token !== 'string' || token.length < 20 || token.length > 2048) {
    return { valid: false, reason: 'invalid_format' };
  }

  const dotIndex = token.indexOf('.');
  if (dotIndex <= 0 || dotIndex !== token.lastIndexOf('.')) {
    return { valid: false, reason: 'invalid_format' };
  }

  const encodedPayload = token.slice(0, dotIndex);
  const providedSig = token.slice(dotIndex + 1);
  if (!/^[A-Za-z0-9_-]+$/.test(encodedPayload) || !/^[A-Za-z0-9_-]{43}$/.test(providedSig)) {
    return { valid: false, reason: 'invalid_format' };
  }

  const expectedSig = computeSignature(encodedPayload, secret);
  if (!safeEqual(providedSig, expectedSig)) {
    return { valid: false, reason: 'invalid_signature' };
  }

  let rawJson: unknown;
  try {
    const decoded = Buffer.from(encodedPayload, 'base64url').toString('utf8');
    rawJson = JSON.parse(decoded);
  } catch {
    return { valid: false, reason: 'invalid_payload' };
  }

  const parsed = tokenPayloadSchema.safeParse(rawJson);
  if (!parsed.success) {
    return { valid: false, reason: 'invalid_payload' };
  }

  const nowSeconds = Math.floor((options?.nowMs ?? Date.now()) / 1000);
  if (parsed.data.exp <= nowSeconds) {
    return { valid: false, reason: 'expired' };
  }

  return {
    valid: true,
    payload: {
      tenantId: parsed.data.tid,
      leadId: parsed.data.lid,
      email: parsed.data.em ?? null,
      issuedAt: parsed.data.iat,
      expiresAt: parsed.data.exp,
    },
  };
}
