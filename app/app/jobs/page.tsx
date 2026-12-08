import type { Metadata } from 'next';
import {
  JobsListPanel,
  type AutomationJobItem,
} from '@/components/app/jobs/JobsListPanel';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Background Jobs',
};

export default async function BackgroundJobsPage() {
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
    return (
      <section aria-labelledby="jobs-heading" className="space-y-4">
        <h1
          id="jobs-heading"
          className="text-2xl font-semibold tracking-tight text-slate-900"
        >
          Background Jobs
        </h1>
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-700">
          Only workspace owners or platform administrators can view background
          automation jobs.
        </div>
      </section>
    );
  }

  const { data: jobsData } = await supabase
    .from('automation_jobs')
    .select(
      'id, lead_id, job_type, status, attempts, run_after, last_error, created_at'
    )
    .eq('tenant_id', membership.tenant.id)
    .in('status', ['pending', 'processing', 'failed'])
    .order('created_at', { ascending: false })
    .limit(50);

  const rawJobs = jobsData ?? [];
  const leadIds = Array.from(
    new Set(
      rawJobs
        .map((j) => j.lead_id)
        .filter((id): id is string => typeof id === 'string')
    )
  );

  const leadNameMap: Record<string, string> = {};
  if (leadIds.length > 0) {
    const { data: leadRows } = await supabase
      .from('leads')
      .select('id, name')
      .eq('tenant_id', membership.tenant.id)
      .in('id', leadIds);

    for (const row of leadRows ?? []) {
      leadNameMap[row.id] = row.name;
    }
  }

  const jobs: AutomationJobItem[] = rawJobs.map((job) => ({
    id: job.id,
    lead_id: job.lead_id,
    leadName: job.lead_id ? leadNameMap[job.lead_id] ?? null : null,
    job_type: job.job_type,
    status: job.status,
    attempts: job.attempts,
    run_after: job.run_after,
    last_error: job.last_error,
    created_at: job.created_at,
  }));

  return (
    <section aria-labelledby="jobs-heading" className="space-y-5">
      <div>
        <h1
          id="jobs-heading"
          className="text-2xl font-semibold tracking-tight text-slate-900"
        >
          Background Jobs
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Pending and failed automation tasks for {membership.tenant.name}.
          Failing jobs retry with backoff up to 5 attempts.
        </p>
      </div>

      <JobsListPanel jobs={jobs} timezone={membership.tenant.timezone} />
    </section>
  );
}
