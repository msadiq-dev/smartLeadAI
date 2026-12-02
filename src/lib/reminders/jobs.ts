import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AutomationJobStatus } from '@/types/database';

function toPayloadObject(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return {};
}

export async function cancelJobWithReason(
  admin: SupabaseClient,
  jobId: string,
  tenantId: string,
  reason: string,
  allowedStatuses: AutomationJobStatus[] = ['pending', 'failed'],
  completedAtIso = new Date().toISOString()
): Promise<{ cancelled: boolean; error?: string }> {
  const { data: existing, error: readErr } = await admin
    .from('automation_jobs')
    .select('id, status, payload')
    .eq('id', jobId)
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (readErr) {
    return { cancelled: false, error: readErr.message };
  }
  if (!existing) {
    return { cancelled: false };
  }

  const currentStatus = existing.status as AutomationJobStatus;
  if (allowedStatuses.length > 0 && !allowedStatuses.includes(currentStatus)) {
    return { cancelled: false };
  }

  const nextPayload = {
    ...toPayloadObject(existing.payload),
    cancel_reason: reason,
  };

  let query = admin
    .from('automation_jobs')
    .update({
      status: 'cancelled',
      completed_at: completedAtIso,
      locked_at: null,
      payload: nextPayload,
    })
    .eq('id', jobId)
    .eq('tenant_id', tenantId);

  if (allowedStatuses.length > 0) {
    query = query.in('status', allowedStatuses);
  }

  const { data: updated, error: updateErr } = await query.select('id');
  if (updateErr) {
    return { cancelled: false, error: updateErr.message };
  }

  return { cancelled: Boolean(updated && updated.length > 0) };
}

export async function cancelLeadFollowupJobsWithReason(
  admin: SupabaseClient,
  args: {
    tenantId: string;
    leadId: string;
    reason: string;
    statuses?: AutomationJobStatus[];
    completedAtIso?: string;
  }
): Promise<{ cancelledCount: number; error?: string }> {
  const statuses = args.statuses ?? ['pending', 'failed'];
  const completedAtIso = args.completedAtIso ?? new Date().toISOString();

  const { data: jobs, error: listErr } = await admin
    .from('automation_jobs')
    .select('id')
    .eq('tenant_id', args.tenantId)
    .eq('lead_id', args.leadId)
    .eq('event_type', 'followup')
    .in('status', statuses);

  if (listErr) {
    return { cancelledCount: 0, error: listErr.message };
  }

  let cancelledCount = 0;
  for (const job of jobs ?? []) {
    const res = await cancelJobWithReason(
      admin,
      job.id as string,
      args.tenantId,
      args.reason,
      statuses,
      completedAtIso
    );
    if (res.error) {
      return { cancelledCount, error: res.error };
    }
    if (res.cancelled) {
      cancelledCount += 1;
    }
  }

  return { cancelledCount };
}
