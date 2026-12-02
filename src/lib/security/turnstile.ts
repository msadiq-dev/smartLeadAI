import 'server-only';
import { getTurnstileSecretKey } from '@/lib/env.server';

interface TurnstileVerifyResponse {
  success: boolean;
  'error-codes'?: string[];
}

export async function verifyTurnstileToken({
  token,
  remoteIp,
}: {
  token: string;
  remoteIp?: string | null;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const secretKey = getTurnstileSecretKey();

  const body = new URLSearchParams();
  body.set('secret', secretKey);
  body.set('response', token);
  if (remoteIp) {
    body.set('remoteip', remoteIp);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      signal: controller.signal,
    });

    if (!res.ok) {
      return { ok: false, reason: `Turnstile upstream HTTP ${res.status}` };
    }

    const data = (await res.json()) as TurnstileVerifyResponse;
    if (!data.success) {
      return {
        ok: false,
        reason: (data['error-codes'] ?? ['verification-failed']).join(', '),
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'Turnstile verification error',
    };
  } finally {
    clearTimeout(timeout);
  }
}
