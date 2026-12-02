import { after, NextResponse, type NextRequest } from 'next/server';
import { getPublicEnv } from '@/lib/env';
import { getIpHashSalt, getPublicIntakeTunablesEnv } from '@/lib/env.server';
import { createAdminClient } from '@/lib/supabase/admin';
import { SupabaseRateLimiter } from '@/lib/rate-limit/supabase-limiter';
import { extractTrustedClientIp } from '@/lib/security/client-ip';
import { verifyTurnstileToken } from '@/lib/security/turnstile';
import { processLeadIntake } from '@/lib/leads/intake';
import { qualifyLeadWithAi } from '@/lib/ai/service';
import { isWorkspaceMonthlyLeadsOverQuota } from '@/lib/billing/queries';
import { handlePublicLeadRequest } from '@/lib/leads/public-intake-handler';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    const tunables = getPublicIntakeTunablesEnv();
    const contentLengthHeader = request.headers.get('content-length');
    const declared = contentLengthHeader ? Number(contentLengthHeader) : 0;
    if (Number.isFinite(declared) && declared > tunables.PUBLIC_INTAKE_MAX_BYTES) {
      return NextResponse.json(
        { ok: false, error: 'Submission payload is too large.' },
        { status: 413, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const rawBody = await request.text();
    const rateLimiter = new SupabaseRateLimiter();
    let appOrigin: string | null = null;
    try {
      appOrigin = new URL(getPublicEnv().NEXT_PUBLIC_APP_URL).origin.toLowerCase();
    } catch {
      appOrigin = null;
    }

    const result = await handlePublicLeadRequest(
      {
        rawBody,
        contentLengthHeader,
        originHeader: request.headers.get('origin'),
        refererHeader: request.headers.get('referer'),
        appOrigin,
        clientIp: extractTrustedClientIp(request.headers),
      },
      {
        rateLimiter,
        maxBytes: tunables.PUBLIC_INTAKE_MAX_BYTES,
        burstLimit: tunables.PUBLIC_INTAKE_BURST_LIMIT,
        burstWindowSeconds: tunables.PUBLIC_INTAKE_BURST_WINDOW_SECONDS,
        dailyIpCap: tunables.PUBLIC_DAILY_IP_CAP,
        dailyTenantCap: tunables.PUBLIC_DAILY_TENANT_CAP,
        dailyCapWindowSeconds: tunables.PUBLIC_DAILY_CAP_WINDOW_SECONDS,
        ipHashSalt: getIpHashSalt(),
        verifyTurnstile: verifyTurnstileToken,
        resolveFormByPublicKey: async (publicKey) => {
          const admin = createAdminClient();
          const { data, error } = await admin
            .from('lead_forms')
            .select(
              'id, tenant_id, public_key, name, active, allowed_origins, success_message, tenants!inner(status)'
            )
            .eq('public_key', publicKey)
            .maybeSingle();

          if (error || !data) return null;

          const joinedTenant = Array.isArray(data.tenants)
            ? data.tenants[0]
            : data.tenants;
          const tenantStatus =
            (joinedTenant as { status?: string } | null)?.status ?? 'inactive';

          return {
            id: data.id as string,
            tenantId: data.tenant_id as string,
            publicKey: data.public_key as string,
            name: data.name as string,
            active: Boolean(data.active),
            allowedOrigins: (data.allowed_origins as string[] | null) ?? [],
            successMessage: (data.success_message as string | null) ?? null,
            tenantStatus,
          };
        },
        saveLead: async (args) => {
          const overQuota = await isWorkspaceMonthlyLeadsOverQuota(args.tenantId);
          const out = await processLeadIntake({
            tenantId: args.tenantId,
            formId: args.formId,
            name: args.name,
            email: args.email,
            phone: args.phone,
            inquiry: args.inquiry,
            source: args.source,
            consentAt: args.consentAt,
            consentText: args.consentText,
            ipHash: args.ipHash,
            skipAiDailyCap: args.skipAiDailyCap,
            overQuota,
          });

          if (!args.skipAiDailyCap) {
            after(async () => {
              try {
                await qualifyLeadWithAi({
                  tenantId: args.tenantId,
                  leadId: out.leadId,
                  replyLanguageOverride: args.preferredLanguage ?? null,
                  triggerSource: 'intake',
                });
              } catch {
                // Errors are handled inside qualifyLeadWithAi; swallow so worker never crashes
              }
            });
          }

          return { leadId: out.leadId, possibleDuplicate: out.possibleDuplicate };
        },
      }
    );

    return NextResponse.json(result.body, {
      status: result.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Unable to submit inquiry right now. Please try again.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
