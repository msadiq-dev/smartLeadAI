import type { Metadata } from 'next';
import Link from 'next/link';
import clsx from 'clsx';
import { requireSuperAdmin } from '@/lib/admin/auth';
import { getCurrentUtcMonthStart } from '@/lib/dashboard/stats';
import { formatInTenantTimezone } from '@/lib/leads/constants';
import { normalizePlanRow } from '@/lib/plans/normalize';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Overview & Tenants',
};

export default async function AdminOverviewPage() {
  await requireSuperAdmin();

  const admin = createAdminClient();
  const currentMonthStart = getCurrentUtcMonthStart();

  const [tenantsRes, subsRes, plansRes, usageRes, failedJobsRes] =
    await Promise.all([
      admin
        .from('tenants')
        .select('id, name, slug, business_type, timezone, created_at')
        .order('created_at', { ascending: false }),
      admin
        .from('subscriptions')
        .select('tenant_id, plan_id, status, current_period_end, created_at')
        .order('created_at', { ascending: false }),
      admin.from('plans').select('*'),
      admin
        .from('usage_monthly')
        .select('tenant_id, period_start, leads_count, ai_calls, emails_sent')
        .gte('period_start', currentMonthStart),
      admin
        .from('automation_jobs')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'failed'),
    ]);

  const tenants = tenantsRes.data ?? [];
  const planMap = new Map(
    (plansRes.data ?? []).map((row) => {
      const normalized = normalizePlanRow(
        row as unknown as Record<string, unknown>
      );
      return [normalized.id, normalized] as const;
    })
  );

  // Latest subscription per tenant.
  const subByTenant = new Map<
    string,
    { plan_id: string; status: string; current_period_end: string | null }
  >();
  for (const sub of subsRes.data ?? []) {
    if (!subByTenant.has(sub.tenant_id)) {
      subByTenant.set(sub.tenant_id, {
        plan_id: sub.plan_id,
        status: sub.status,
        current_period_end: sub.current_period_end,
      });
    }
  }

  let totalLeadsMonth = 0;
  let totalAiCallsMonth = 0;
  let totalEmailsMonth = 0;

  const usageByTenant = new Map<
    string,
    { leads_count: number; ai_calls: number; emails_sent: number }
  >();

  for (const row of usageRes.data ?? []) {
    totalLeadsMonth += row.leads_count;
    totalAiCallsMonth += row.ai_calls;
    totalEmailsMonth += row.emails_sent;

    const existing = usageByTenant.get(row.tenant_id) ?? {
      leads_count: 0,
      ai_calls: 0,
      emails_sent: 0,
    };
    usageByTenant.set(row.tenant_id, {
      leads_count: existing.leads_count + row.leads_count,
      ai_calls: existing.ai_calls + row.ai_calls,
      emails_sent: existing.emails_sent + row.emails_sent,
    });
  }

  const failedJobsCount = failedJobsRes.count ?? 0;

  return (
    <section aria-labelledby="admin-overview-heading" className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1
            id="admin-overview-heading"
            className="text-2xl font-semibold tracking-tight text-slate-900"
          >
            Platform Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Workspace metrics, current-month usage, and plan management across
            all tenants.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/admin/plans"
            className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 whitespace-nowrap hover:bg-slate-50"
          >
            Edit plans
          </Link>
          <Link
            href="/admin/audit"
            className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 whitespace-nowrap hover:bg-slate-50"
          >
            View audit log
          </Link>
        </div>
      </div>

      {/* Platform KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Tenants</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
            {tenants.length.toLocaleString()}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Leads this month</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
            {totalLeadsMonth.toLocaleString()}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            AI calls this month
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
            {totalAiCallsMonth.toLocaleString()}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            Emails this month
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
            {totalEmailsMonth.toLocaleString()}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Failed jobs</p>
          <p
            className={clsx(
              'mt-2 text-2xl font-semibold tabular-nums',
              failedJobsCount > 0 ? 'text-red-700' : 'text-slate-900'
            )}
          >
            {failedJobsCount.toLocaleString()}
          </p>
        </div>
      </div>

      {/* Tenants Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            Workspaces ({tenants.length.toLocaleString()})
          </h2>
        </div>

        {tenants.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No workspaces have been created yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="px-4 py-3">Workspace</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Period end</th>
                  <th className="px-4 py-3 text-right">Leads</th>
                  <th className="px-4 py-3 text-right">AI calls</th>
                  <th className="px-4 py-3 text-right">Emails</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tenants.map((tenant) => {
                  const sub = subByTenant.get(tenant.id);
                  const plan = sub ? planMap.get(sub.plan_id) : undefined;
                  const usage = usageByTenant.get(tenant.id) ?? {
                    leads_count: 0,
                    ai_calls: 0,
                    emails_sent: 0,
                  };

                  return (
                    <tr key={tenant.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <Link
                          href={`/admin/tenants/${tenant.id}`}
                          className="font-medium text-emerald-700 hover:text-emerald-800 hover:underline"
                        >
                          {tenant.name}
                        </Link>
                        <div className="font-mono text-xs text-slate-500">
                          {tenant.slug}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="font-medium text-slate-900">
                          {plan?.name ?? '—'}
                        </span>
                        {plan?.code ? (
                          <span className="ml-1.5 font-mono text-xs text-slate-500">
                            ({plan.code})
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 capitalize whitespace-nowrap text-slate-700">
                        {sub?.status?.replace(/_/g, ' ') ?? 'none'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {sub?.current_period_end
                          ? formatInTenantTimezone(
                              sub.current_period_end,
                              tenant.timezone
                            )
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-800 tabular-nums">
                        {usage.leads_count.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-800 tabular-nums">
                        {usage.ai_calls.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-800 tabular-nums">
                        {usage.emails_sent.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <Link
                          href={`/admin/tenants/${tenant.id}`}
                          className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                        >
                          Manage
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
