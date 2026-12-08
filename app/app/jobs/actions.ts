'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant } from '@/lib/tenant';

const uuidSchema = z.string().uuid('Invalid job ID.');

export async function retryFailedJobAction(input: {
  jobId: string;
}): Promise<{ ok: boolean; message: string }> {
  const parsed = uuidSchema.safeParse(input.jobId);
  if (!parsed.success) {
    return { ok: false, message: 'Invalid job ID.' };
  }

  const membership = await requireCurrentTenant();
  const supabase = await createClient();

  let isAuthorized = membership.role === 'owner';
  if (!isAuthorized) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('is_super_admin')
      .eq('id', membership.user.id)
      .maybeSingle();
    isAuthorized = profile?.is_super_admin === true;
  }

  if (!isAuthorized) {
    return {
      ok: false,
      message: 'Only workspace owners can retry background jobs.',
    };
  }

  const admin = createAdminClient();
  const { data: updated, error } = await admin
    .from('automation_jobs')
    .update({
      status: 'pending',
      attempts: 0,
      last_error: null,
      run_after: new Date().toISOString(),
    })
    .eq('id', parsed.data)
    .eq('tenant_id', membership.tenant.id)
    .eq('status', 'failed')
    .select('id')
    .maybeSingle();

  if (error || !updated) {
    return {
      ok: false,
      message: 'Failed job not found or already queued.',
    };
  }

  revalidatePath('/app/jobs');
  return { ok: true, message: 'Job re-queued for the next worker run.' };
}
