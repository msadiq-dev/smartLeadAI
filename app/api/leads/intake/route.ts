import { after, NextResponse, type NextRequest } from 'next/server';
import { analyzeLead } from '@/lib/ai/analyze';
import { getSafeErrorMessage, mapDatabaseError } from '@/lib/errors';
import {
  buildCorsHeaders,
  evaluateCors,
  getRequestSiteOrigins,
} from '@/lib/forms/cors';
import { lookupPublicFormAllowedOrigins } from '@/lib/forms/public-form';
import { getMessages, normalizeLocale } from '@/lib/i18n';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  createPublicIntakeSchema,
  normalizePhoneToE164PK,
} from '@/lib/validation/intake';

export const runtime = 'nodejs';

const TURNSTILE_VERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';

function extractClientIp(request: NextRequest): string {
  const vercelIp = request.headers.get('x-vercel-forwarded-for')?.split(',').pop()?.trim();
  if (vercelIp) return vercelIp;

  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;

  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;

  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const parts = forwardedFor
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    const rightmost = parts[parts.length - 1];
    if (rightmost) return rightmost;
  }

  return 'unknown';
}

function getSameOrigins(request: NextRequest): Set<string> {
  return getRequestSiteOrigins({
    nextUrlOrigin: request.nextUrl.origin,
    host: request.headers.get('host'),
    forwardedHost: request.headers.get('x-forwarded-host'),
    forwardedProto: request.headers.get('x-forwarded-proto'),
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
  });
}

async function verifyTurnstileToken(
  token: string,
  ip: string
): Promise<{ ok: boolean; reason?: 'missing_config' | 'invalid' }> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    return { ok: false, reason: 'missing_config' };
  }

  try {
    const body = new URLSearchParams({
      secret,
      response: token,
    });
    if (ip !== 'unknown') {
      body.set('remoteip', ip);
    }

    const res = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      cache: 'no-store',
    });

    if (!res.ok) {
      return { ok: false, reason: 'invalid' };
    }

    const data = (await res.json()) as { success?: boolean };
    return data.success === true
      ? { ok: true }
      : { ok: false, reason: 'invalid' };
  } catch {
    return { ok: false, reason: 'invalid' };
  }
}

export async function OPTIONS(request: NextRequest) {
  const originHeader = request.headers.get('origin');
  const sameOrigins = getSameOrigins(request);
  const formId = request.nextUrl.searchParams.get('formId')?.trim() ?? '';

  let allowedOrigins: string[] | null = null;
  if (originHeader && formId) {
    allowedOrigins = await lookupPublicFormAllowedOrigins(formId);
  }

  const cors = evaluateCors(originHeader, sameOrigins, allowedOrigins);
  if (!cors.allowed) {
    return new NextResponse(null, { status: 403, headers: { Vary: 'Origin' } });
  }

  return new NextResponse(null, {
    status: 204,
    headers: buildCorsHeaders(cors.allowOriginHeader),
  });
}

export async function POST(request: NextRequest) {
  const originHeader = request.headers.get('origin');
  const sameOrigins = getSameOrigins(request);

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid request body.' },
      { status: 400 }
    );
  }

  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return NextResponse.json(
      { error: 'Invalid request body.' },
      { status: 400 }
    );
  }

  const bodyRecord = rawBody as Record<string, unknown>;
  const rawFormId =
    typeof bodyRecord.formId === 'string' ? bodyRecord.formId.trim() : '';

  // Enforce strict CORS: same-origin by default, or explicit public_forms.allowed_origins.
  let allowedFormOrigins: string[] | null = null;
  const initialCors = evaluateCors(originHeader, sameOrigins, null);
  if (initialCors.isCrossOrigin) {
    if (rawFormId && rawFormId.length <= 128) {
      allowedFormOrigins = await lookupPublicFormAllowedOrigins(rawFormId);
    }
  }

  const cors = evaluateCors(originHeader, sameOrigins, allowedFormOrigins);
  const corsHeaders = buildCorsHeaders(cors.allowOriginHeader);

  if (!cors.allowed) {
    return NextResponse.json(
      { error: 'Origin not allowed.' },
      { status: 403, headers: { Vary: 'Origin' } }
    );
  }

  // Silently accept honeypot submissions so automated bots do not learn or probe further.
  if (
    typeof bodyRecord.companyWebsite === 'string' &&
    bodyRecord.companyWebsite.trim().length > 0
  ) {
    return NextResponse.json({ ok: true }, { status: 200, headers: corsHeaders });
  }

  const locale = normalizeLocale(
    typeof bodyRecord.locale === 'string' ? bodyRecord.locale : undefined
  );
  const formMessages = getMessages(locale).leadForm;

  const parsed = createPublicIntakeSchema(formMessages.validation).safeParse(
    bodyRecord
  );
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? formMessages.errors.generic,
      },
      { status: 400, headers: corsHeaders }
    );
  }

  if (!parsed.data.turnstileToken) {
    return NextResponse.json(
      { error: formMessages.verification.requiredError },
      { status: 400, headers: corsHeaders }
    );
  }

  const ip = extractClientIp(request);

  // Verify Cloudflare Turnstile challenge before rate-limiting or touching the database.
  const turnstileResult = await verifyTurnstileToken(
    parsed.data.turnstileToken,
    ip
  );
  if (!turnstileResult.ok) {
    if (turnstileResult.reason === 'missing_config') {
      return NextResponse.json(
        { error: formMessages.verification.missingWidget },
        { status: 500, headers: corsHeaders }
      );
    }
    return NextResponse.json(
      { error: formMessages.verification.failedError },
      { status: 400, headers: corsHeaders }
    );
  }

  const admin = createAdminClient();

  // Enforce per-IP, per-form rate limit (max 5 requests per 10 minutes).
  const { data: withinLimit, error: rateLimitError } = await admin.rpc(
    'hit_rate_limit',
    {
      p_key: `${ip}:${parsed.data.formId}`,
      p_max: 5,
      p_window_seconds: 600,
    }
  );

  if (rateLimitError) {
    return NextResponse.json(
      { error: getSafeErrorMessage(rateLimitError) },
      { status: 500, headers: corsHeaders }
    );
  }

  if (withinLimit === false) {
    return NextResponse.json(
      { error: formMessages.errors.rateLimited },
      { status: 429, headers: corsHeaders }
    );
  }

  // Normalize optional phone number to E.164 (defaulting to PK).
  const phoneResult = normalizePhoneToE164PK(
    parsed.data.phone,
    formMessages.validation.phoneInvalid
  );
  if (!phoneResult.ok) {
    return NextResponse.json(
      { error: phoneResult.error },
      { status: 400, headers: corsHeaders }
    );
  }

  // Call ingest_lead using the service-role client; AI analysis runs via the queued job, not inline here.
  const { data: ingestData, error: ingestError } = await admin.rpc(
    'ingest_lead',
    {
      p_public_form_id: parsed.data.formId,
      p_name: parsed.data.name,
      p_email: parsed.data.email,
      p_phone: phoneResult.phone,
      p_inquiry: parsed.data.inquiry,
      p_source: 'form',
      p_source_detail: cors.isCrossOrigin ? 'embedded_form' : 'hosted_form',
      p_consent_basis: 'public_form',
      p_language: parsed.data.preferredLanguage || null,
    }
  );

  const rawPayloadError =
    !ingestError &&
    ingestData &&
    typeof ingestData === 'object' &&
    !Array.isArray(ingestData) &&
    'error' in ingestData &&
    ingestData.error
      ? { message: String((ingestData as Record<string, unknown>).error) }
      : null;

  const effectiveError = ingestError ?? rawPayloadError;
  if (effectiveError) {
    const mapped = mapDatabaseError(effectiveError);

    if (mapped.code === 'form_not_found') {
      return NextResponse.json(
        { error: formMessages.errors.formUnavailable },
        { status: 404, headers: corsHeaders }
      );
    }

    if (mapped.code === 'consent_required') {
      return NextResponse.json(
        { error: formMessages.errors.consentRequired },
        { status: 400, headers: corsHeaders }
      );
    }

    if (mapped.code === 'quota_exceeded') {
      return NextResponse.json(
        { error: formMessages.errors.quotaExceeded },
        { status: 429, headers: corsHeaders }
      );
    }

    return NextResponse.json(
      { error: mapped.message },
      { status: 400, headers: corsHeaders }
    );
  }

  // Extract created lead/job identifiers safely without exposing them in the HTTP response.
  let createdLeadId: string | null = null;
  let createdJobId: string | null = null;

  if (typeof ingestData === 'string') {
    createdLeadId = ingestData;
  } else if (
    ingestData &&
    typeof ingestData === 'object' &&
    !Array.isArray(ingestData)
  ) {
    const obj = ingestData as Record<string, unknown>;
    const rawLeadId = obj.lead_id ?? obj.leadId ?? obj.id;
    const rawJobId = obj.job_id ?? obj.jobId ?? obj.ai_job_id;
    if (typeof rawLeadId === 'string') createdLeadId = rawLeadId;
    if (typeof rawJobId === 'string') createdJobId = rawJobId;
  }

  // Return only { ok: true }; never expose lead_id or tenant_id to public callers.
  const response = NextResponse.json(
    { ok: true },
    { status: 200, headers: corsHeaders }
  );

  // Run inline AI analysis after the HTTP response; any failure leaves the job pending for cron.
  if (createdLeadId) {
    const leadIdForAfter = createdLeadId;
    const jobIdForAfter = createdJobId;
    after(async () => {
      try {
        await analyzeLead(leadIdForAfter, { jobId: jobIdForAfter });
      } catch {
        // Intentionally silent: do not log lead text; automation_jobs remains pending for cron retry.
      }
    });
  }

  return response;
}
