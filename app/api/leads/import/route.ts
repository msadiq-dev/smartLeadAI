import { revalidatePath } from 'next/cache';
import { NextResponse, type NextRequest } from 'next/server';
import { getSafeErrorMessage } from '@/lib/errors';
import { getRequestSiteOrigins, normalizeOrigin } from '@/lib/forms/cors';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { getCurrentTenant } from '@/lib/tenant';
import {
  CSV_BATCH_SIZE,
  executeCsvImportSchema,
  validateAndNormalizeCsvRow,
  type CsvRowError,
  type NormalizedCsvLead,
} from '@/lib/validation/import';

export const runtime = 'nodejs';

function extractNumericLeadLimit(limits: unknown): number | null {
  if (!limits || typeof limits !== 'object' || Array.isArray(limits)) {
    return null;
  }
  const obj = limits as Record<string, unknown>;
  for (const key of ['leads_per_month', 'monthly_leads', 'leads', 'max_leads']) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      return Math.floor(val);
    }
  }
  return null;
}

async function getRemainingMonthlyLeadSlots(
  admin: ReturnType<typeof createAdminClient>,
  tenantId: string
): Promise<number | null> {
  const { data: sub } = await admin
    .from('subscriptions')
    .select('plan_id, status')
    .eq('tenant_id', tenantId)
    .in('status', ['active', 'trialing'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!sub?.plan_id) {
    return null;
  }

  const { data: plan } = await admin
    .from('plans')
    .select('limits')
    .eq('id', sub.plan_id)
    .maybeSingle();

  const monthlyLimit = extractNumericLeadLimit(plan?.limits);
  if (monthlyLimit === null) {
    return null;
  }

  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const periodStart = monthStart.toISOString().slice(0, 10);

  const { data: usage } = await admin
    .from('usage_monthly')
    .select('leads_count')
    .eq('tenant_id', tenantId)
    .gte('period_start', periodStart)
    .order('period_start', { ascending: false })
    .limit(1)
    .maybeSingle();

  const used = usage?.leads_count ?? 0;
  return Math.max(0, monthlyLimit - used);
}

export async function POST(request: NextRequest) {
  // Verify same-origin on cookie-authenticated POST requests.
  const originHeader = request.headers.get('origin');
  if (originHeader) {
    const normalizedOrigin = normalizeOrigin(originHeader);
    const sameOrigins = getRequestSiteOrigins({
      nextUrlOrigin: request.nextUrl.origin,
      host: request.headers.get('host'),
      forwardedHost: request.headers.get('x-forwarded-host'),
      forwardedProto: request.headers.get('x-forwarded-proto'),
      siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
    });
    if (!normalizedOrigin || !sameOrigins.has(normalizedOrigin)) {
      return NextResponse.json(
        { error: 'Origin not allowed.' },
        { status: 403 }
      );
    }
  }

  const membership = await getCurrentTenant();
  if (!membership) {
    return NextResponse.json(
      { error: 'Please sign in to an active workspace before importing.' },
      { status: 401 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid import request body.' },
      { status: 400 }
    );
  }

  const parsed = executeCsvImportSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? 'Invalid import configuration.',
      },
      { status: 400 }
    );
  }

  const { fileName, hasConsent, mapping, rows } = parsed.data;
  if (!mapping.name) {
    return NextResponse.json(
      { error: 'Please map a CSV column to the Name field.' },
      { status: 400 }
    );
  }
  if (!mapping.email && !mapping.phone) {
    return NextResponse.json(
      { error: 'Please map at least an Email or Phone column.' },
      { status: 400 }
    );
  }

  // Validate and normalize every row on the server.
  const validLeads: NormalizedCsvLead[] = [];
  const errors: CsvRowError[] = [];

  for (let i = 0; i < rows.length; i += 1) {
    const result = validateAndNormalizeCsvRow(rows[i], i + 1, mapping);
    if (result.ok) {
      validLeads.push(result.lead);
    } else {
      errors.push(result.error);
    }
  }

  const supabase = await createClient();
  const admin = createAdminClient();

  // Check monthly leads quota once for the batch, then enforce per-row with consume_quota.
  const remainingSlots = await getRemainingMonthlyLeadSlots(
    admin,
    membership.tenant.id
  );

  let candidateLeads = validLeads;
  let quotaHitBeforeBatch = false;
  if (remainingSlots !== null && validLeads.length > remainingSlots) {
    quotaHitBeforeBatch = true;
    candidateLeads = validLeads.slice(0, remainingSlots);
    for (const skippedLead of validLeads.slice(remainingSlots)) {
      errors.push({
        row: skippedLead.row,
        name: skippedLead.name,
        email: skippedLead.email ?? '',
        phone: skippedLead.phone ?? '',
        reason: 'Monthly lead quota reached; row skipped.',
      });
    }
  }

  const consentBasis = hasConsent
    ? 'imported_with_consent'
    : 'imported_unverified';
  const consentAt = hasConsent ? new Date().toISOString() : null;

  let importedCount = 0;
  let quotaExhausted = false;

  for (let offset = 0; offset < candidateLeads.length; offset += CSV_BATCH_SIZE) {
    if (quotaExhausted) {
      break;
    }

    const chunk = candidateLeads.slice(offset, offset + CSV_BATCH_SIZE);
    const approvedForBatch: NormalizedCsvLead[] = [];

    for (let idx = 0; idx < chunk.length; idx += 1) {
      const lead = chunk[idx];
      const { data: quotaOk, error: quotaError } = await admin.rpc(
        'consume_quota',
        {
          p_tenant_id: membership.tenant.id,
          p_metric: 'leads',
          p_amount: 1,
        }
      );

      if (quotaError) {
        const reason = getSafeErrorMessage(quotaError);
        for (const remainingLead of candidateLeads.slice(offset + idx)) {
          errors.push({
            row: remainingLead.row,
            name: remainingLead.name,
            email: remainingLead.email ?? '',
            phone: remainingLead.phone ?? '',
            reason,
          });
        }
        quotaExhausted = true;
        break;
      }

      if (quotaOk === false) {
        for (const remainingLead of candidateLeads.slice(offset + idx)) {
          errors.push({
            row: remainingLead.row,
            name: remainingLead.name,
            email: remainingLead.email ?? '',
            phone: remainingLead.phone ?? '',
            reason: 'Monthly lead quota reached; row skipped.',
          });
        }
        quotaExhausted = true;
        break;
      }

      approvedForBatch.push(lead);
    }

    if (approvedForBatch.length === 0) {
      continue;
    }

    // Insert leads in batches of up to 100 using the user's RLS client.
    const leadInserts = approvedForBatch.map((lead) => ({
      tenant_id: membership.tenant.id,
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      inquiry: lead.inquiry,
      source: 'csv_import',
      source_detail: lead.source_detail,
      status: 'new',
      consent_basis: consentBasis,
      consent_at: consentAt,
    }));

    const { data: insertedLeads, error: insertError } = await supabase
      .from('leads')
      .insert(leadInserts)
      .select('id');

    if (insertError || !insertedLeads) {
      const reason = getSafeErrorMessage(insertError);
      for (const failedLead of approvedForBatch) {
        errors.push({
          row: failedLead.row,
          name: failedLead.name,
          email: failedLead.email ?? '',
          phone: failedLead.phone ?? '',
          reason,
        });
      }
      continue;
    }

    importedCount += insertedLeads.length;

    const eventInserts = insertedLeads.map((inserted) => ({
      tenant_id: membership.tenant.id,
      lead_id: inserted.id,
      event_type: 'created',
      actor_user_id: membership.user.id,
      payload: {
        source: 'csv_import',
        file_name: fileName,
      },
    }));

    await supabase.from('lead_events').insert(eventInserts);
  }

  errors.sort((a, b) => a.row - b.row);

  const jobStatus =
    importedCount > 0 ? 'completed' : errors.length > 0 ? 'failed' : 'completed';

  const { data: jobRow } = await supabase
    .from('import_jobs')
    .insert({
      tenant_id: membership.tenant.id,
      file_name: fileName,
      total_rows: rows.length,
      imported: importedCount,
      skipped: errors.length,
      error_report: errors.map((err) => ({
        row: err.row,
        name: err.name,
        email: err.email,
        phone: err.phone,
        reason: err.reason,
      })),
      status: jobStatus,
    })
    .select('id')
    .maybeSingle();

  revalidatePath('/app/import');
  revalidatePath('/app/leads');

  return NextResponse.json({
    ok: true,
    summary: {
      jobId: jobRow?.id ?? null,
      fileName,
      totalRows: rows.length,
      imported: importedCount,
      skipped: errors.length,
      quotaExceeded: quotaHitBeforeBatch || quotaExhausted,
      errors,
    },
  });
}
