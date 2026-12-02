import { describe, expect, it, vi } from 'vitest';
import {
  GENERIC_FORM_UNAVAILABLE_MSG,
  handlePublicLeadRequest,
  PUBLIC_INTAKE_MAX_BYTES,
  type PublicIntakeDependencies,
} from '@/lib/leads/public-intake-handler';

function createDeps(
  overrides: Partial<PublicIntakeDependencies> = {}
): PublicIntakeDependencies {
  return {
    rateLimiter: {
      check: vi.fn().mockResolvedValue({
        allowed: true,
        remaining: 4,
        resetAtIso: new Date(Date.now() + 60_000).toISOString(),
      }),
    },
    verifyTurnstile: vi.fn().mockResolvedValue({ ok: true }),
    resolveFormByPublicKey: vi.fn().mockResolvedValue({
      id: '33333333-3333-4333-8333-333333333333',
      tenantId: '11111111-1111-4111-8111-111111111111',
      publicKey: 'frm_valid_12345',
      name: 'Primary Inquiry Form',
      active: true,
      allowedOrigins: [],
      successMessage: null,
      tenantStatus: 'active',
    }),
    saveLead: vi.fn().mockResolvedValue({
      leadId: '22222222-2222-4222-8222-222222222222',
      possibleDuplicate: false,
    }),
    ...overrides,
  };
}

const VALID_BODY = {
  publicKey: 'frm_valid_12345',
  name: 'Bilal Ahmed',
  email: 'bilal@example.pk',
  phone: '0300-1234567',
  inquiry: 'Interested in a 10 marla plot in DHA Phase 6.',
  consent: true,
  preferredLanguage: 'roman_ur',
  turnstileToken: 'test-turnstile-token',
  website: '',
};

describe('Public lead intake handler', () => {
  it('accepts a valid submission, maps to the resolved tenant, and hides internal UUIDs', async () => {
    const deps = createDeps();
    const res = await handlePublicLeadRequest(
      {
        rawBody: JSON.stringify(VALID_BODY),
        clientIp: '203.0.113.10',
      },
      deps
    );

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    if (res.body.ok) {
      expect(res.body.referenceCode).toMatch(/^SL-[A-F0-9]{8}$/);
    }
    expect(deps.saveLead).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: '11111111-1111-4111-8111-111111111111',
        formId: '33333333-3333-4333-8333-333333333333',
        source: 'web_form',
        consentText: 'Hosted web form consent (Primary Inquiry Form)',
        preferredLanguage: 'roman_ur',
      })
    );
  });

  it('rejects oversized payload (> 16 KB)', async () => {
    const deps = createDeps();
    const bigBody = JSON.stringify({
      ...VALID_BODY,
      inquiry: 'x'.repeat(PUBLIC_INTAKE_MAX_BYTES + 100),
    });

    const res = await handlePublicLeadRequest(
      {
        rawBody: bigBody,
        contentLengthHeader: String(bigBody.length),
        clientIp: '203.0.113.10',
      },
      deps
    );

    expect(res.status).toBe(413);
    expect(res.body.ok).toBe(false);
    expect(deps.saveLead).not.toHaveBeenCalled();
  });

  it('rejects missing consent, missing/invalid email, and invalid optional phone while allowing email-only leads', async () => {
    const deps = createDeps();

    const noConsent = await handlePublicLeadRequest(
      {
        rawBody: JSON.stringify({ ...VALID_BODY, consent: false }),
        clientIp: '203.0.113.10',
      },
      deps
    );
    expect(noConsent.status).toBe(400);

    const badEmail = await handlePublicLeadRequest(
      {
        rawBody: JSON.stringify({ ...VALID_BODY, email: 'bad-email', phone: '' }),
        clientIp: '203.0.113.10',
      },
      deps
    );
    expect(badEmail.status).toBe(400);

    const missingEmailWithPhone = await handlePublicLeadRequest(
      {
        rawBody: JSON.stringify({ ...VALID_BODY, email: '', phone: '03001234567' }),
        clientIp: '203.0.113.10',
      },
      deps
    );
    expect(missingEmailWithPhone.status).toBe(400);

    const badPhone = await handlePublicLeadRequest(
      {
        rawBody: JSON.stringify({ ...VALID_BODY, phone: '0300123' }),
        clientIp: '203.0.113.10',
      },
      deps
    );
    expect(badPhone.status).toBe(400);
    expect(deps.saveLead).not.toHaveBeenCalled();

    const emailOnlyRes = await handlePublicLeadRequest(
      {
        rawBody: JSON.stringify({ ...VALID_BODY, phone: '' }),
        clientIp: '203.0.113.10',
      },
      deps
    );
    expect(emailOnlyRes.status).toBe(201);
  });

  it('rejects submissions when the honeypot field is filled', async () => {
    const deps = createDeps();
    const res = await handlePublicLeadRequest(
      {
        rawBody: JSON.stringify({ ...VALID_BODY, website: 'https://spam-bot.example' }),
        clientIp: '203.0.113.10',
      },
      deps
    );

    expect(res.status).toBe(400);
    expect(deps.verifyTurnstile).not.toHaveBeenCalled();
    expect(deps.saveLead).not.toHaveBeenCalled();
  });

  it('rejects when rate limit is exceeded', async () => {
    const deps = createDeps({
      rateLimiter: {
        check: vi.fn().mockResolvedValue({
          allowed: false,
          remaining: 0,
          resetAtIso: new Date().toISOString(),
        }),
      },
    });

    const res = await handlePublicLeadRequest(
      {
        rawBody: JSON.stringify(VALID_BODY),
        clientIp: '203.0.113.10',
      },
      deps
    );

    expect(res.status).toBe(429);
    expect(deps.saveLead).not.toHaveBeenCalled();
  });

  it('rejects bad Turnstile token before resolving tenant form', async () => {
    const deps = createDeps({
      verifyTurnstile: vi.fn().mockResolvedValue({ ok: false, reason: 'invalid-input-response' }),
    });

    const res = await handlePublicLeadRequest(
      {
        rawBody: JSON.stringify(VALID_BODY),
        clientIp: '203.0.113.10',
      },
      deps
    );

    expect(res.status).toBe(400);
    expect(deps.resolveFormByPublicKey).not.toHaveBeenCalled();
    expect(deps.saveLead).not.toHaveBeenCalled();
  });

  it('returns identical generic errors for unknown and inactive form IDs', async () => {
    const unknownDeps = createDeps({
      resolveFormByPublicKey: vi.fn().mockResolvedValue(null),
    });
    const inactiveDeps = createDeps({
      resolveFormByPublicKey: vi.fn().mockResolvedValue({
        id: '33333333-3333-4333-8333-333333333333',
        tenantId: '11111111-1111-4111-8111-111111111111',
        publicKey: 'frm_valid_12345',
        name: 'Paused Form',
        active: false,
        allowedOrigins: [],
        successMessage: null,
        tenantStatus: 'active',
      }),
    });

    const unknownRes = await handlePublicLeadRequest(
      { rawBody: JSON.stringify(VALID_BODY), clientIp: '203.0.113.10' },
      unknownDeps
    );
    const inactiveRes = await handlePublicLeadRequest(
      { rawBody: JSON.stringify(VALID_BODY), clientIp: '203.0.113.10' },
      inactiveDeps
    );

    expect(unknownRes.status).toBe(400);
    expect(inactiveRes.status).toBe(400);
    expect(unknownRes.body).toEqual({ ok: false, error: GENERIC_FORM_UNAVAILABLE_MSG });
    expect(inactiveRes.body).toEqual({ ok: false, error: GENERIC_FORM_UNAVAILABLE_MSG });
  });

  it('enforces allowed_origins when configured', async () => {
    const deps = createDeps({
      resolveFormByPublicKey: vi.fn().mockResolvedValue({
        id: '33333333-3333-4333-8333-333333333333',
        tenantId: '11111111-1111-4111-8111-111111111111',
        publicKey: 'frm_valid_12345',
        name: 'Restricted Form',
        active: true,
        allowedOrigins: ['https://agency.pk'],
        successMessage: null,
        tenantStatus: 'active',
      }),
    });

    const badOrigin = await handlePublicLeadRequest(
      {
        rawBody: JSON.stringify(VALID_BODY),
        originHeader: 'https://evil.example',
        clientIp: '203.0.113.10',
      },
      deps
    );
    expect(badOrigin.status).toBe(403);
    expect(badOrigin.body).toEqual({ ok: false, error: GENERIC_FORM_UNAVAILABLE_MSG });

    const goodOrigin = await handlePublicLeadRequest(
      {
        rawBody: JSON.stringify(VALID_BODY),
        originHeader: 'https://agency.pk',
        appOrigin: 'https://app.smartlead.pk',
        clientIp: '203.0.113.10',
      },
      deps
    );
    expect(goodOrigin.status).toBe(201);

    // Submissions from the app's own origin (NEXT_PUBLIC_APP_URL) must always pass
    // even when allowed_origins only lists other external domains.
    const ownOrigin = await handlePublicLeadRequest(
      {
        rawBody: JSON.stringify(VALID_BODY),
        originHeader: 'https://app.smartlead.pk',
        appOrigin: 'https://app.smartlead.pk',
        clientIp: '203.0.113.10',
      },
      deps
    );
    expect(ownOrigin.status).toBe(201);
  });

  it('derives client IP strictly from platform headers with Vercel precedence and ignores spoofed body fields', async () => {
    const { extractTrustedClientIp } = await import('@/lib/security/client-ip');

    // 1. x-vercel-forwarded-for wins over x-forwarded-for and x-real-ip
    const vercelHeaders = new Headers({
      'x-vercel-forwarded-for': '203.0.113.55, 10.0.0.2',
      'x-forwarded-for': '198.51.100.42',
      'x-real-ip': '198.51.100.99',
    });
    expect(extractTrustedClientIp(vercelHeaders)).toBe('203.0.113.55');

    // 2. x-forwarded-for (first IP) wins over x-real-ip when x-vercel-forwarded-for is absent
    const forwardedHeaders = new Headers({
      'x-forwarded-for': '198.51.100.42, 10.0.0.1',
      'x-real-ip': '198.51.100.99',
    });
    const derivedIp = extractTrustedClientIp(forwardedHeaders);
    expect(derivedIp).toBe('198.51.100.42');

    // 3. x-real-ip used when forwarding headers are absent
    expect(extractTrustedClientIp(new Headers({ 'x-real-ip': '192.0.2.77' }))).toBe(
      '192.0.2.77'
    );

    // 4. Fallback when no IP headers exist
    expect(extractTrustedClientIp(new Headers())).toBe('unknown');

    const deps = createDeps();
    const res = await handlePublicLeadRequest(
      {
        rawBody: JSON.stringify({
          ...VALID_BODY,
          ip: '1.1.1.1',
          clientIp: '8.8.8.8',
          x_forwarded_for: '9.9.9.9',
        }),
        clientIp: derivedIp,
      },
      deps
    );

    expect(res.status).toBe(201);
    expect(deps.rateLimiter.check).toHaveBeenCalledWith(
      'public_lead:198.51.100.42:frm_valid_12345',
      5,
      60
    );
  });
});
