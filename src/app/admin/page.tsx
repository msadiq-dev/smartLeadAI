import Link from 'next/link';
import { AlertTriangle, Building2, CreditCard, TrendingUp } from 'lucide-react';
import { requirePlatformAdminOrNotFound } from '@/lib/admin/auth';
import { getAdminOverviewStats } from '@/lib/admin/queries';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminOverviewPage() {
  await requirePlatformAdminOrNotFound();
  const stats = await getAdminOverviewStats();

  const cards = [
    {
      label: 'Total tenants',
      value: stats.tenantsCount,
      sub: `${stats.activeTenantsCount} active · ${stats.suspendedTenantsCount} suspended`,
      href: '/admin/tenants',
      icon: Building2,
    },
    {
      label: 'Active subscriptions',
      value: stats.activeSubscriptionsCount,
      sub: 'Billing status = active',
      href: '/admin/subscriptions',
      icon: CreditCard,
    },
    {
      label: 'Leads this month',
      value: stats.leadsThisMonth,
      sub: `Aggregated from usage_monthly (${stats.currentPeriodStart})`,
      href: '/admin/usage',
      icon: TrendingUp,
    },
    {
      label: 'Failed jobs',
      value: stats.failedJobsCount,
      sub: 'automation_jobs status = failed',
      href: '/admin/audit-logs',
      icon: AlertTriangle,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Platform overview</h1>
        <p className="mt-1 text-sm text-slate-600">
          Operational metrics across all workspaces without exposing lead or email content.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              href={card.href}
              className="hover-card rounded-xl border border-slate-200 bg-white p-4 sm:p-5 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {card.label}
                </p>
                <Icon className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
              </div>
              <p className="mt-3 font-mono text-3xl font-bold tabular-nums text-slate-900">
                {card.value.toLocaleString('en-US')}
              </p>
              <p className="mt-1.5 text-xs text-slate-500">{card.sub}</p>
            </Link>
          );
        })}
      </div>

      {/* Monthly Rollup + Quick Actions */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Monthly platform rollup</h2>
            <Link
              href="/admin/usage"
              className="inline-flex min-h-11 items-center text-xs font-medium text-teal-800 hover:underline"
            >
              View usage breakdown
            </Link>
          </div>
          <dl className="grid gap-3 md:grid-cols-3 border-t border-slate-100 pt-3 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Leads recorded</dt>
              <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {stats.leadsThisMonth.toLocaleString('en-US')}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">AI calls executed</dt>
              <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {stats.aiCallsThisMonth.toLocaleString('en-US')}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Emails sent</dt>
              <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {stats.emailsThisMonth.toLocaleString('en-US')}
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Admin workflows</h2>
          <div className="grid gap-2.5 md:grid-cols-2">
            <Link
              href="/admin/tenants"
              className="flex min-h-11 items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              <span>Manage workspaces</span>
              <span className="text-xs text-slate-500">Suspend / reactivate</span>
            </Link>
            <Link
              href="/admin/plans"
              className="flex min-h-11 items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              <span>Configure plans</span>
              <span className="text-xs text-slate-500">Limits & pricing</span>
            </Link>
            <Link
              href="/admin/subscriptions"
              className="flex min-h-11 items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              <span>Activate subscriptions</span>
              <span className="text-xs text-slate-500">Manual billing</span>
            </Link>
            <Link
              href="/admin/audit-logs"
              className="flex min-h-11 items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              <span>Inspect audit logs</span>
              <span className="text-xs text-slate-500">All admin & system events</span>
            </Link>
          </div>
        </section>
      </div>

      {/* Recent Audit Activity */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">Recent audit events</h2>
          <Link
            href="/admin/audit-logs"
            className="inline-flex min-h-11 items-center text-xs font-medium text-teal-800 hover:underline"
          >
            View all logs
          </Link>
        </div>

        {stats.recentAuditLogs.length === 0 ? (
          <p className="text-sm text-slate-500">No audit log entries recorded yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-xs sm:text-sm">
            {stats.recentAuditLogs.map((log) => (
              <li
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-slate-900">{log.action}</p>
                  <p className="text-xs text-slate-500 wrap-anywhere">
                    {log.tenantName ? `${log.tenantName} (${log.tenantSlug})` : 'Platform-wide'} ·{' '}
                    {log.targetType}:{log.targetId.slice(0, 8)}
                  </p>
                </div>
                <time
                  dateTime={log.createdAt}
                  className="font-mono text-xs text-slate-500 tabular-nums shrink-0"
                >
                  {new Date(log.createdAt).toLocaleString('en-PK', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
