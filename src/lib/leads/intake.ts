import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { consumeTenantQuota } from '@/lib/billing/quota';
import type { LeadSource } from '@/lib/leads/lifecycle';
import { normalizeEmail, normalizeLeadContacts } from '@/lib/leads/normalization';
import type { LeadMetadata } from '@/types/database';

export { normalizeEmail };

export interface LeadIntakeParams {
  tenantId: string;
  formId?: string | null;
  name: string;
  email: string;
  phone?: string | null;
  inquiry: string;
  source: LeadSource;
  consentAt?: string | null;
  consentText?: string | null;
  ipHash?: string | null;
  actorUserId?: string | null;
  skipAiDailyCap?: boolean;
  overQuota?: boolean;
  /**
   * Optional authenticated RLS client (used for manual entry by tenant members).
   * Public intake omits this and uses the server-only admin client.
   */
  dbClient?: SupabaseClient;
  adminClient?: SupabaseClient;
}

export interface LeadIntakeOutput {
  leadId: string;
  possibleDuplicate: boolean;
  emailSuppressed: boolean;
  overQuota: boolean;
  normalizedEmail: string;
  normalizedPhone: string | null;
}

/**
 * Unified lead intake pipeline shared by web forms and manual entry.
 * - Requires valid email (NOT NULL in live DB).
 * - Checks tenant active status (C2) and duplicates without `.or()` string interpolation (C1).
 * - Checks suppression_list and flags metadata.possible_duplicate / metadata.over_quota / metadata.daily_cap_exceeded.
 * - Calls consume_quota(p_tenant_id, 'leads', 1) cleanly without ever dropping valid leads.
 * - Records an automation_logs entry (plus optional lead_notes for manual consent notes).
 */
export async function processLeadIntake(
  params: LeadIntakeParams
): Promise<LeadIntakeOutput> {
  const adminClient = params.adminClient ?? createAdminClient();
  const writerClient = params.dbClient ?? adminClient;

  const contacts = normalizeLeadContacts({
    email: params.email,
    phone: params.phone,
  });

  if (!contacts.ok) {
    throw new Error(contacts.error);
  }

  const { normalizedEmail, normalizedPhone } = contacts;

  // Enforce active tenant guard (C2)
  const { data: tenantRow, error: tenantErr } = await adminClient
    .from('tenants')
    .select('status')
    .eq('id', params.tenantId)
    .maybeSingle();

  if (tenantErr || !tenantRow || tenantRow.status !== 'active') {
    throw new Error('Workspace is unavailable or inactive.');
  }

  // C1-safe duplicate checks (no .or() string interpolation) & suppression check
  const [emailDupRes, phoneDupRes, suppressionRes, quotaRes] = await Promise.all([
    writerClient
      .from('leads')
      .select('id')
      .eq('tenant_id', params.tenantId)
      .ilike('email', normalizedEmail)
      .limit(1),
    normalizedPhone
      ? writerClient
          .from('leads')
          .select('id')
          .eq('tenant_id', params.tenantId)
          .eq('phone', normalizedPhone)
          .limit(1)
      : Promise.resolve({ data: [], error: null }),
    adminClient
      .from('suppression_list')
      .select('id')
      .eq('tenant_id', params.tenantId)
      .eq('email', normalizedEmail)
      .limit(1),
    consumeTenantQuota(adminClient, params.tenantId, 'leads', 1),
  ]);

  if (emailDupRes.error) {
    throw new Error('Failed duplicate email check.');
  }
  if (phoneDupRes.error) {
    throw new Error('Failed duplicate phone check.');
  }
  if (suppressionRes.error) {
    throw new Error('Failed suppression check.');
  }
  if (quotaRes.reason === 'rpc_error') {
    throw new Error('Failed checking monthly lead quota.');
  }

  // H2 fail-closed: only allowed when consume_quota explicitly returned allowed === true
  const quotaAllowed = quotaRes.allowed === true;
  const effectiveOverQuota = Boolean(params.overQuota) || !quotaAllowed;

  const possibleDuplicate =
    Boolean(emailDupRes.data && emailDupRes.data.length > 0) ||
    Boolean(phoneDupRes.data && phoneDupRes.data.length > 0);
  const emailSuppressed = Boolean(suppressionRes.data && suppressionRes.data.length > 0);

  const metadata: LeadMetadata = {
    ...(possibleDuplicate ? { possible_duplicate: true } : {}),
    ...(effectiveOverQuota ? { over_quota: true } : {}),
    ...(params.skipAiDailyCap ? { daily_cap_exceeded: true } : {}),
  };

  let insertedLeadId: string;

  if (params.dbClient) {
    // Respect least-privilege authenticated column INSERT grant on public.leads
    const { data: insertedLead, error: insertErr } = await params.dbClient
      .from('leads')
      .insert({
        tenant_id: params.tenantId,
        name: params.name.trim(),
        email: normalizedEmail,
        phone: normalizedPhone,
        inquiry: params.inquiry.trim(),
        source: params.source,
        status: 'new',
      })
      .select('id')
      .single();

    if (insertErr || !insertedLead) {
      throw new Error('Failed saving lead.');
    }
    insertedLeadId = insertedLead.id as string;

    const serverMetaPatch: Record<string, unknown> = {};
    if (Object.keys(metadata).length > 0) serverMetaPatch.metadata = metadata;
    if (params.consentAt !== undefined) serverMetaPatch.consent_at = params.consentAt;
    if (params.consentText !== undefined) {
      serverMetaPatch.consent_text = params.consentText?.trim() || null;
    }
    if (params.formId) serverMetaPatch.form_id = params.formId;
    if (params.ipHash) serverMetaPatch.ip_hash = params.ipHash;

    if (Object.keys(serverMetaPatch).length > 0) {
      await adminClient
        .from('leads')
        .update(serverMetaPatch)
        .eq('id', insertedLeadId)
        .eq('tenant_id', params.tenantId);
    }
  } else {
    const { data: insertedLead, error: insertErr } = await adminClient
      .from('leads')
      .insert({
        tenant_id: params.tenantId,
        form_id: params.formId ?? null,
        name: params.name.trim(),
        email: normalizedEmail,
        phone: normalizedPhone,
        inquiry: params.inquiry.trim(),
        source: params.source,
        status: 'new',
        consent_at: params.consentAt ?? (params.source === 'web_form' ? new Date().toISOString() : null),
        consent_text: params.consentText?.trim() || null,
        ip_hash: params.ipHash ?? null,
        metadata,
      })
      .select('id')
      .single();

    if (insertErr || !insertedLead) {
      throw new Error('Failed saving lead.');
    }
    insertedLeadId = insertedLead.id as string;
  }

  // Record non-PII operational log in automation_logs
  const logsToInsert: Array<Record<string, unknown>> = [
    {
      tenant_id: params.tenantId,
      lead_id: insertedLeadId,
      workflow: 'intake',
      action: 'lead.created',
      status: 'success',
      safe_metadata: {
        source: params.source,
        possible_duplicate: possibleDuplicate,
        email_suppressed: emailSuppressed,
        over_quota: effectiveOverQuota,
      },
    },
  ];

  if (params.skipAiDailyCap) {
    logsToInsert.push({
      tenant_id: params.tenantId,
      lead_id: insertedLeadId,
      workflow: 'intake',
      action: 'lead.daily_threshold_review',
      status: 'skipped',
      safe_metadata: {
        source: params.source,
        reason: 'daily_tenant_threshold',
      },
    });
  }

  await adminClient
    .from('automation_logs')
    .insert(logsToInsert.length === 1 ? logsToInsert[0] : logsToInsert);

  return {
    leadId: insertedLeadId,
    possibleDuplicate,
    emailSuppressed,
    overQuota: effectiveOverQuota,
    normalizedEmail,
    normalizedPhone,
  };
}
