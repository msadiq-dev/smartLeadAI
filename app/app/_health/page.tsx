import type { Metadata } from 'next';
import { requireSuperAdmin } from '@/lib/admin/auth';
import { runDbHealthChecks } from '@/lib/db-health';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Database Health Check',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function DbHealthPage() {
  await requireSuperAdmin();

  const report = await runDbHealthChecks();

  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Temporary diagnostic page: delete{' '}
        <code className="font-mono font-medium">app/app/_health/page.tsx</code>{' '}
        before production launch.
      </div>

      <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold text-slate-900">
            Database &amp; RLS Health Check
          </h1>
          <span
            className={
              report.allPassed
                ? 'rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700'
                : 'rounded-md bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700'
            }
          >
            {report.allPassed ? 'All checks passed' : 'Action needed'}
          </span>
        </div>

        <ul className="mt-6 space-y-3">
          {report.checks.map((check) => (
            <li
              key={check.id}
              className="flex items-start gap-3 rounded-lg border border-slate-200 p-4"
            >
              <span
                aria-hidden="true"
                className={
                  check.ok
                    ? 'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white'
                    : 'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-600 text-xs font-bold text-white'
                }
              >
                {check.ok ? '✓' : '✕'}
              </span>
              <div>
                <p className="text-sm font-medium text-slate-900">
                  {check.label}
                </p>
                <p className="mt-0.5 text-sm text-slate-600">{check.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
