import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { logServerEvent } from '@/lib/observability/logger';
import { evaluateReminderAction } from '@/lib/reminders/rules';
import type { AutomationJobRecord, LeadStatus } from '@/types/database';

export interface CronRemindersBatchResult {
  claimed: number;
  done: number;
  cancelled: number;
  failed: number;
}

export async function runDueRemindersCronBatch(options?: {
  adminClient?: SupabaseClient;
  batchSize?: number;
}): Promise<CronRemindersBatchResult> {
  const admin = options?.adminClient ?? createAdminClient();
  const batchSize = Math.min(Math.max(options?.batchSize ?? 25, 1), 25);

  const { data: claimedRows, error: claimErr } = await admin.rpc('claim_due_jobs', {
    p_event_type: 'followup',
    p_limit: batchSize,
  });

  if (claimErr) {
    throw new Error('claim_due_jobs failed.');
  }

  const jobs = (claimedRows ?? []) as AutomationJobRecord[];
  let done = 0;
  let cancelled = 0;
  let failed = 0;

  for (const job of jobs) {
    try {
      const nowIso = new Date().toISOString();
      const basePayload =
        job.payload && typeof job.payload === 'object' && !Array.isArray(job.payload)
          ? job.payload
          : {};

      if (!job.lead_id) {
        await admin
          .from('automation_jobs')
          .update({
            status: 'cancelled',
            completed_at: nowIso,
            locked_at: null,
            payload: { ...basePayload, cancel_reason: 'missing_lead_id' },
          })
          .eq('id', job.id)
          .eq('tenant_id', job.tenant_id);
        cancelled += 1;
        continue;
      }

      // Verify tenant active (C2), lead state, and automation settings
      const [{ data: tenant }, { data: lead, error: leadErr }, { data: settings }] =
        await Promise.all([
          admin
            .from('tenants')
            .select('status')
            .eq('id', job.tenant_id)
            .maybeSingle(),
          admin
            .from('leads')
            .select('id, tenant_id, status, email, archived_at, replied_at')
            .eq('tenant_id', job.tenant_id)
            .eq('id', job.lead_id)
            .maybeSingle(),
          admin
            .from('automation_settings')
            .select('followup_enabled, delay_hours')
            .eq('tenant_id', job.tenant_id)
            .maybeSingle(),
        ]);

      if (!tenant || tenant.status !== 'active') {
        await admin
          .from('automation_jobs')
          .update({
            status: 'cancelled',
            completed_at: nowIso,
            locked_at: null,
            payload: { ...basePayload, cancel_reason: 'tenant_inactive' },
          })
          .eq('id', job.id)
          .eq('tenant_id', job.tenant_id);
        cancelled += 1;
        continue;
      }

      if (leadErr || !lead) {
        await admin
          .from('automation_jobs')
          .update({
            status: 'cancelled',
            completed_at: nowIso,
            locked_at: null,
            payload: { ...basePayload, cancel_reason: 'lead_not_found' },
          })
          .eq('id', job.id)
          .eq('tenant_id', job.tenant_id);
        cancelled += 1;
        continue;
      }

      const [suppressionRes, repliedLogRes] = await Promise.all([
        lead.email
          ? admin
              .from('suppression_list')
              .select('id')
              .eq('tenant_id', job.tenant_id)
              .eq('email', (lead.email as string).toLowerCase())
              .limit(1)
          : Promise.resolve({ data: [] }),
        admin
          .from('automation_logs')
          .select('id')
          .eq('tenant_id', job.tenant_id)
          .eq('lead_id', job.lead_id)
          .eq('action', 'lead.replied')
          .gte('created_at', job.created_at)
          .limit(1),
      ]);

      const isEmailSuppressed = Boolean(
        suppressionRes.data && suppressionRes.data.length > 0
      );
      const hasRepliedSinceSchedule =
        Boolean(lead.replied_at && (lead.replied_at as string) >= job.created_at) ||
        Boolean(repliedLogRes.data && repliedLogRes.data.length > 0);

      const decision = evaluateReminderAction({
        trigger: 'cron_due',
        lead: {
          status: lead.status as LeadStatus,
          archivedAt: (lead.archived_at as string | null) ?? null,
          isEmailSuppressed,
        },
        settings: {
          followupEnabled: settings?.followup_enabled ?? false,
          delayHours: typeof settings?.delay_hours === 'number' ? settings.delay_hours : 48,
        },
        hasRepliedSinceSchedule,
      });

      if (decision.action === 'cancel') {
        const { error: cancelJobErr } = await admin
          .from('automation_jobs')
          .update({
            status: 'cancelled',
            completed_at: nowIso,
            locked_at: null,
            payload: { ...basePayload, cancel_reason: decision.reason },
          })
          .eq('id', job.id)
          .eq('tenant_id', job.tenant_id);
        if (cancelJobErr) {
          throw new Error('Failed cancelling reminder job.');
        }

        await admin.from('automation_logs').insert({
          tenant_id: job.tenant_id,
          lead_id: job.lead_id,
          job_id: job.id,
          workflow: 'followup',
          action: 'followup.cancelled',
          status: 'skipped',
          safe_metadata: {
            reason: decision.reason,
            source: 'cron_reminders',
          },
        });

        cancelled += 1;
        continue;
      }

      if (decision.action === 'mark_due') {
        if (decision.nextLeadStatus === 'follow_up_due') {
          const { error: leadUpdErr } = await admin
            .from('leads')
            .update({
              status: 'follow_up_due',
            })
            .eq('tenant_id', job.tenant_id)
            .eq('id', job.lead_id)
            .eq('status', 'contacted');
          if (leadUpdErr) {
            throw new Error('Failed updating lead follow_up_due status.');
          }
        }

        await admin.from('automation_logs').insert({
          tenant_id: job.tenant_id,
          lead_id: job.lead_id,
          job_id: job.id,
          workflow: 'followup',
          action: 'followup.due',
          status: 'success',
          safe_metadata: {
            previous_status: lead.status,
            next_status: decision.nextLeadStatus ?? lead.status,
          },
        });

        const { error: doneErr } = await admin.rpc('complete_job', {
          p_job_id: job.id,
        });
        if (doneErr) {
          throw new Error('Failed completing reminder job.');
        }

        done += 1;
      }
    } catch {
      await admin.rpc('fail_job', {
        p_job_id: job.id,
        p_error: 'cron_processing_error',
      });
      failed += 1;
    }
  }

  logServerEvent('info', 'cron.reminders.batch', {
    claimed: jobs.length,
    done,
    cancelled,
    failed,
    jobIds: jobs.map((j) => j.id),
  });

  return {
    claimed: jobs.length,
    done,
    cancelled,
    failed,
  };
}
