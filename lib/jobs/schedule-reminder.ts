import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { computeReminderRunAfter } from './rules';

// Schedule a single follow-up reminder job upon a lead's first contact event;
// the unique idempotency_key 'rem:<leadId>:1' ensures subsequent contacts no-op safely.
export async function scheduleFirstContactReminderJob(
  tenantId: string,
  leadId: string
): Promise<void> {
  const admin = createAdminClient();

  const { data: settings } = await admin
    .from('automation_settings')
    .select('delay_hours')
    .eq('tenant_id', tenantId)
    .maybeSingle();

  const runAfter = computeReminderRunAfter(settings?.delay_hours);

  const { error } = await admin.from('automation_jobs').insert({
    tenant_id: tenantId,
    lead_id: leadId,
    job_type: 'reminder',
    run_after: runAfter,
    status: 'pending',
    idempotency_key: `rem:${leadId}:1`,
  });

  // Ignore duplicate key error (23505) because only the first contact schedules ':1'.
  if (error && error.code !== '23505') {
    throw new Error('Failed to schedule follow-up reminder job.');
  }
}
