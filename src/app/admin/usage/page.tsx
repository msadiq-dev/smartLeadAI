import { requirePlatformAdminOrNotFound } from '@/lib/admin/auth';
import { listAdminUsageMonthly } from '@/lib/admin/queries';
import { formatLimitNumber } from '@/lib/billing/format';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminUsagePage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  await requirePlatformAdminOrNotFound();
  const params = await searchParams;
  const usage = await listAdminUsageMonthly(params.period);

  const totals = usage.rows.reduce(
    (acc, row) => ({
      leads: acc.leads + row.leadsCount,
      aiCalls: acc.aiCalls + row.aiCalls,
      emails: acc.emails + row.emailsSent,
    }),
    { leads: 0, aiCalls: 0, emails: 0 }
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Monthly usage</h1>
          <p className="mt-1 text-sm text-slate-600">
            Per-workspace monthly counters from usage_monthly compared against active plan limits.
          </p>
        </div>

        <form method="GET" className="flex w-full sm:w-auto flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 sm:flex-none">
            <label htmlFor="usage-period" className="mb-1 block text-xs font-medium text-slate-600">
              Billing period
            </label>
            <select
              id="usage-period"
              name="period"
              defaultValue={usage.selectedPeriod}
              className="w-full sm:w-auto min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base md:text-sm text-slate-900"
            >
              {usage.availablePeriods.map((period) => (
                <option key={period} value={period}>
                  {period}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Apply
          </button>
        </form>
      </div>

      {/* Period Summary */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Leads ({usage.selectedPeriod})</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {totals.leads.toLocaleString('en-US')}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">AI calls</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {totals.aiCalls.toLocaleString('en-US')}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Emails sent</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {totals.emails.toLocaleString('en-US')}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Tracked workspaces</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
            {usage.rows.length.toLocaleString('en-US')}
          </p>
        </div>
      </div>

      {/* Workspace Usage Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        {usage.rows.length === 0 ? (
          <p className="text-sm text-slate-500">
            No workspace usage recorded for period {usage.selectedPeriod}.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
              <thead>
                <tr className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 pe-4">Workspace</th>
                  <th className="py-2.5 pe-4">Plan</th>
                  <th className="py-2.5 pe-4">Leads</th>
                  <th className="py-2.5 pe-4">AI calls</th>
                  <th className="py-2.5 pe-4">Emails</th>
                  <th className="py-2.5">Seats limit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usage.rows.map((row) => (
                  <tr key={row.id}>
                    <td className="py-3 pe-4">
                      <p className="font-medium text-slate-900">{row.tenantName}</p>
                      <p className="font-mono text-xs text-slate-500">
                        {row.tenantSlug} · {row.tenantStatus}
                      </p>
                    </td>
                    <td className="py-3 pe-4 text-slate-700">{row.planName}</td>
                    <td className="py-3 pe-4 font-mono tabular-nums text-slate-900">
                      {row.leadsCount.toLocaleString('en-US')} / {formatLimitNumber(row.leadsLimit)}
                    </td>
                    <td className="py-3 pe-4 font-mono tabular-nums text-slate-900">
                      {row.aiCalls.toLocaleString('en-US')} / {formatLimitNumber(row.aiCallsLimit)}
                    </td>
                    <td className="py-3 pe-4 font-mono tabular-nums text-slate-900">
                      {row.emailsSent.toLocaleString('en-US')} / {formatLimitNumber(row.emailsLimit)}
                    </td>
                    <td className="py-3 font-mono text-xs tabular-nums text-slate-600">
                      {formatLimitNumber(row.seatsLimit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
