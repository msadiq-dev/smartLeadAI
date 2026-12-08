'use client';

import { useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { RefreshCw } from 'lucide-react';
import { retryFailedJobAction } from '@/app/app/jobs/actions';
import { useToast } from '@/components/ui/ToastProvider';
import { formatInTenantTimezone } from '@/lib/leads/constants';

export interface AutomationJobItem {
  id: string;
  lead_id: string | null;
  leadName: string | null;
  job_type: string;
  status: string;
  attempts: number;
  run_after: string;
  last_error: string | null;
  created_at: string;
}

interface JobsListPanelProps {
  jobs: AutomationJobItem[];
  timezone: string;
}

function getJobTypeLabel(jobType: string): string {
  switch (jobType) {
    case 'ai_analysis':
      return 'AI analysis';
    case 'reminder':
      return 'Follow-up reminder';
    case 'followup':
      return 'Follow-up draft';
    default:
      return jobType.replace(/_/g, ' ');
  }
}

function getJobStatusBadgeClass(status: string): string {
  switch (status) {
    case 'failed':
      return 'border-red-200 bg-red-50 text-red-800';
    case 'processing':
      return 'border-sky-200 bg-sky-50 text-sky-800';
    case 'pending':
    default:
      return 'border-amber-200 bg-amber-50 text-amber-800';
  }
}

export function JobsListPanel({ jobs, timezone }: JobsListPanelProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();

  const pendingCount = jobs.filter(
    (j) => j.status === 'pending' || j.status === 'processing'
  ).length;
  const failedCount = jobs.filter((j) => j.status === 'failed').length;

  function handleRetry(jobId: string) {
    startTransition(async () => {
      const result = await retryFailedJobAction({ jobId });
      showToast(result.message, result.ok ? 'success' : 'error');
      if (result.ok) {
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">
            Pending &amp; processing
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
            {pendingCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">
            Failed (max attempts reached)
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
            {failedCount}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        {jobs.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-slate-900">
              No pending or failed jobs
            </p>
            <p className="mt-1 text-sm text-slate-500">
              All scheduled AI analyses, reminders, and follow-up tasks are up
              to date.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="px-4 py-3">Job type</th>
                  <th className="px-4 py-3">Lead</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Attempts</th>
                  <th className="px-4 py-3">Scheduled for</th>
                  <th className="px-4 py-3">Last error</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {jobs.map((job) => (
                  <tr key={job.id} className="align-top hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                      {getJobTypeLabel(job.job_type)}
                    </td>
                    <td className="px-4 py-3">
                      {job.lead_id ? (
                        <Link
                          href={`/app/leads/${job.lead_id}`}
                          className="font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
                        >
                          {job.leadName || 'View lead'}
                        </Link>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={clsx(
                          'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium capitalize',
                          getJobStatusBadgeClass(job.status)
                        )}
                      >
                        {job.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {job.attempts} / 5
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatInTenantTimezone(job.run_after, timezone)}
                    </td>
                    <td className="max-w-xs px-4 py-3 text-xs text-red-700">
                      {job.last_error ? (
                        <p className="break-words">{job.last_error}</p>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {job.status === 'failed' ? (
                        <button
                          type="button"
                          onClick={() => handleRetry(job.id)}
                          disabled={isPending}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-60"
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Retry</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
