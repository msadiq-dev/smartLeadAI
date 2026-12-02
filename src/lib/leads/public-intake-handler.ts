import crypto from 'node:crypto';
import type { RateLimiter } from '@/lib/rate-limit/limiter';
import { publicLeadIntakeSchema } from '@/lib/validation/leads';
import type { SupportedLanguage } from '@/types/database';

export const PUBLIC_INTAKE_MAX_BYTES = 16 * 1024; // 16 KB max body size
export const DEFAULT_PUBLIC_INTAKE_BURST_LIMIT = 5;
export const DEFAULT_PUBLIC_INTAKE_BURST_WINDOW_SECONDS = 60;
export const DEFAULT_PUBLIC_DAILY_IP_CAP = 20;
export const DEFAULT_PUBLIC_DAILY_TENANT_CAP = 200;
export const DEFAULT_PUBLIC_DAILY_CAP_WINDOW_SECONDS = 86_400;
export const GENERIC_FORM_UNAVAILABLE_MSG =
  'This inquiry form is unavailable or no longer accepting submissions.';

export interface ResolvedPublicForm {
  id: string;
  tenantId: string;
  publicKey: string;
  name: string;
  active: boolean;
  allowedOrigins: string[];
  successMessage: string | null;
  tenantStatus: string;
}

export interface PublicIntakeDependencies {
  rateLimiter: RateLimiter;
  maxBytes?: number;
  burstLimit?: number;
  burstWindowSeconds?: number;
  dailyIpCap?: number;
  dailyTenantCap?: number;
  dailyCapWindowSeconds?: number;
  ipHashSalt?: string;
  verifyTurnstile: (args: {
    token: string;
    remoteIp?: string | null;
  }) => Promise<{ ok: true } | { ok: false; reason: string }>;
  resolveFormByPublicKey: (publicKey: string) => Promise<ResolvedPublicForm | null>;
  saveLead: (args: {
    tenantId: string;
    formId: string;
    name: string;
    email: string;
    phone?: string | null;
    inquiry: string;
    source: 'web_form';
    consentAt: string;
    consentText: string;
    ipHash?: string | null;
    preferredLanguage?: SupportedLanguage | null;
    skipAiDailyCap?: boolean;
  }) => Promise<{ leadId: string; possibleDuplicate: boolean }>;
}

export interface PublicIntakeHttpRequest {
  rawBody: string;
  contentLengthHeader?: string | null;
  originHeader?: string | null;
  refererHeader?: string | null;
  appOrigin?: string | null;
  clientIp: string;
}

export interface PublicIntakeHttpResponse {
  status: number;
  body:
    | { ok: true; referenceCode: string; message?: string }
    | { ok: false; error: string; fieldErrors?: Record<string, string> };
}

function normalizeOriginUrl(rawUrl: string | null | undefined): string | null {
  const candidate = rawUrl?.trim();
  if (!candidate) return null;
  try {
    return new URL(candidate).origin.toLowerCase();
  } catch {
    return null;
  }
}

function extractRequestOrigin(
  originHeader: string | null | undefined,
  refererHeader: string | null | undefined
): string | null {
  return normalizeOriginUrl(originHeader) ?? normalizeOriginUrl(refererHeader);
}

export function computeIpHash(clientIp: string, salt: string): string {
  return crypto
    .createHash('sha256')
    .update(`${salt}:${clientIp.trim()}`, 'utf8')
    .digest('hex');
}

export async function handlePublicLeadRequest(
  req: PublicIntakeHttpRequest,
  deps: PublicIntakeDependencies
): Promise<PublicIntakeHttpResponse> {
  const maxBytes = deps.maxBytes ?? PUBLIC_INTAKE_MAX_BYTES;

  // 1. Body size limit (declared header + UTF-8 byte length)
  if (req.contentLengthHeader) {
    const declaredBytes = Number(req.contentLengthHeader);
    if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
      return {
        status: 413,
        body: { ok: false, error: 'Submission payload is too large.' },
      };
    }
  }

  if (Buffer.byteLength(req.rawBody, 'utf8') > maxBytes) {
    return {
      status: 413,
      body: { ok: false, error: 'Submission payload is too large.' },
    };
  }

  let jsonPayload: unknown;
  try {
    jsonPayload = JSON.parse(req.rawBody);
  } catch {
    return {
      status: 400,
      body: { ok: false, error: 'Invalid request payload.' },
    };
  }

  // 2. Zod schema validation
  const parsed = publicLeadIntakeSchema.safeParse(jsonPayload);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form');
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return {
      status: 400,
      body: {
        ok: false,
        error: 'Please review the highlighted fields and try again.',
        fieldErrors,
      },
    };
  }

  const input = parsed.data;

  // 3. Honeypot check
  if (input.website && input.website.trim().length > 0) {
    return {
      status: 400,
      body: { ok: false, error: 'Unable to submit inquiry.' },
    };
  }

  // 4. Rate limit (IP + publicKey burst + strict per-IP daily cap)
  const burstLimit = deps.burstLimit ?? DEFAULT_PUBLIC_INTAKE_BURST_LIMIT;
  const burstWindowSeconds =
    deps.burstWindowSeconds ?? DEFAULT_PUBLIC_INTAKE_BURST_WINDOW_SECONDS;
  const rateKey = `public_lead:${req.clientIp}:${input.publicKey}`;
  const rateCheck = await deps.rateLimiter.check(
    rateKey,
    burstLimit,
    burstWindowSeconds
  );
  if (!rateCheck.allowed) {
    return {
      status: 429,
      body: {
        ok: false,
        error: 'Too many submissions. Please wait a minute and try again.',
      },
    };
  }

  const utcDay = new Date().toISOString().slice(0, 10);
  const dailyCapWindowSeconds =
    deps.dailyCapWindowSeconds ?? DEFAULT_PUBLIC_DAILY_CAP_WINDOW_SECONDS;
  const dailyIpCap = deps.dailyIpCap ?? DEFAULT_PUBLIC_DAILY_IP_CAP;
  const dailyIpCheck = await deps.rateLimiter.check(
    `public_ip_daily:${req.clientIp}:${utcDay}`,
    dailyIpCap,
    dailyCapWindowSeconds
  );
  if (!dailyIpCheck.allowed) {
    return {
      status: 429,
      body: {
        ok: false,
        error: 'Too many submissions from your connection today. Please try again tomorrow.',
      },
    };
  }

  // 5. Turnstile verification
  const turnstileResult = await deps.verifyTurnstile({
    token: input.turnstileToken,
    remoteIp: req.clientIp,
  });

  if (!turnstileResult.ok) {
    return {
      status: 400,
      body: {
        ok: false,
        error: 'Verification check failed. Please complete the challenge and retry.',
      },
    };
  }

  // 6. Resolve form server-side (unknown, inactive form, or inactive tenant return identical generic error)
  const form = await deps.resolveFormByPublicKey(input.publicKey);
  if (!form || !form.active || form.tenantStatus !== 'active') {
    return {
      status: 400,
      body: { ok: false, error: GENERIC_FORM_UNAVAILABLE_MSG },
    };
  }

  // 7. Check Origin against allowed_origins if configured
  if (form.allowedOrigins.length > 0) {
    const reqOrigin = extractRequestOrigin(req.originHeader, req.refererHeader);
    const appOrigin = normalizeOriginUrl(req.appOrigin);
    const normalizedAllowed = form.allowedOrigins.map((o) => o.toLowerCase());
    const isOwnAppOrigin = Boolean(appOrigin && reqOrigin === appOrigin);
    const isAllowedExternal = Boolean(reqOrigin && normalizedAllowed.includes(reqOrigin));
    if (!reqOrigin || (!isOwnAppOrigin && !isAllowedExternal)) {
      return {
        status: 403,
        body: { ok: false, error: GENERIC_FORM_UNAVAILABLE_MSG },
      };
    }
  }

  // 8. Per-tenant daily threshold
  const dailyCap = deps.dailyTenantCap ?? DEFAULT_PUBLIC_DAILY_TENANT_CAP;
  const dailyTenantCheck = await deps.rateLimiter.check(
    `public_daily_tenant:${form.tenantId}:${utcDay}`,
    dailyCap,
    dailyCapWindowSeconds
  );
  const skipAiDailyCap = !dailyTenantCheck.allowed;

  const ipHash = deps.ipHashSalt ? computeIpHash(req.clientIp, deps.ipHashSalt) : null;

  // 9. Save lead via shared processLeadIntake()
  await deps.saveLead({
    tenantId: form.tenantId,
    formId: form.id,
    name: input.name,
    email: input.email,
    phone: input.phone || null,
    inquiry: input.inquiry,
    source: 'web_form',
    consentAt: new Date().toISOString(),
    consentText: `Hosted web form consent (${form.name})`,
    ipHash,
    preferredLanguage: input.preferredLanguage ? input.preferredLanguage : null,
    ...(skipAiDailyCap ? { skipAiDailyCap: true } : {}),
  });

  const randomCode = crypto.randomBytes(4).toString('hex').toUpperCase();
  return {
    status: 201,
    body: {
      ok: true,
      referenceCode: `SL-${randomCode}`,
      ...(form.successMessage ? { message: form.successMessage } : {}),
    },
  };
}
