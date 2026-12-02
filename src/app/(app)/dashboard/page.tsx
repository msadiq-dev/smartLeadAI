import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app/app-shell';
import { OverLimitBanner } from '@/components/billing/over-limit-banner';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';
import { getDashboardStats } from '@/lib/leads/queries';
import { getAiUsageSummary } from '@/lib/ai/queries';
import { getDashboardDueReminders, getPilotMetrics } from '@/lib/reminders/queries';
import { LEAD_STATUSES, LEAD_STATUS_LABELS } from '@/lib/leads/lifecycle';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const context = await getCurrentWorkspaceContext();
  if (!context) {
    redirect('/login');
  }

  if (!context.workspace) {
    redirect(context.suspendedWorkspace ? '/suspended' : '/onboarding');
  }

  const { workspace } = context;
  const [stats, aiUsage, reminders, pilotMetrics] = await Promise.all([
    getDashboardStats(workspace.tenantId),
    getAiUsageSummary(workspace.tenantId),
    getDashboardDueReminders(workspace.tenantId),
    getPilotMetrics(workspace.tenantId),
  ]);

  const editedPercent =
    pilotMetrics.openedRepliesTotal > 0
      ? Math.round((pilotMetrics.openedRepliesEdited / pilotMetrics.openedRepliesTotal) * 100)
      : null;

  return (
    <AppShell workspace={workspace} userEmail={context.email}>
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Workspace overview
            </h1>
            <p className="mt-1 text-base sm:text-sm text-slate-600 wrap-anywhere">
              Live lead counts, due follow-ups, and recent activity for {workspace.name}.
            </p>
          </div>
          <div className="flex w-full sm:w-auto flex-wrap items-center gap-2.5">
            <Link
              href="/forms"
              className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Hosted form
            </Link>
            <Link
              href="/leads"
              className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
            >
              View leads
            </Link>
          </div>
        </div>

        <OverLimitBanner
          tenantSlug={workspace.slug}
          overQuotaCount={stats.overQuotaLeadsCount}
        />

        {workspace.role === 'owner' && stats.dailyCapLeadsCount > 0 && (
          <div
            role="status"
            className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 flex flex-wrap items-center justify-between gap-2"
          >
            <p className="min-w-0">
              <strong>Daily hosted-form threshold reached:</strong> {stats.dailyCapLeadsCount}{' '}
              {stats.dailyCapLeadsCount === 1 ? 'inquiry was' : 'inquiries were'} saved without
              automatic AI analysis so no lead is lost. Review and trigger AI manually on any
              lead if needed.
            </p>
            <Link
              href="/leads?source=web_form"
              className="inline-flex min-h-11 items-center text-xs font-semibold text-amber-900 underline underline-offset-2 shrink-0"
            >
              Review hosted leads
            </Link>
          </div>
        )}

        {/* KPI Row */}
        <section aria-label="Workspace metrics">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <p className="text-xs font-medium text-slate-500">Total Active Leads</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {stats.totalLeads}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {stats.newLeads7d} added in the last 7 days
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <p className="text-xs font-medium text-slate-500">New Leads</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {stats.newLeads}
              </p>
              <p className="mt-1 text-xs text-slate-500">Awaiting first contact</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <p className="text-xs font-medium text-slate-500">Due Reminders</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {reminders.dueCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                <Link
                  href="/leads?status=follow_up_due"
                  className="inline-flex min-h-11 items-center text-teal-700 hover:underline"
                >
                  View follow-ups due
                </Link>
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
              <p className="text-xs font-medium text-slate-500">AI Calls This Month</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {aiUsage.aiCallsUsed} /{' '}
                {aiUsage.aiCallsLimit !== null ? aiUsage.aiCallsLimit : 'Unconfigured'}
              </p>
              <p className="mt-1 text-xs text-slate-500 flex flex-wrap items-center gap-1">
                <span>{workspace.planName} ·</span>
                <Link href="/settings/ai" className="inline-flex min-h-11 items-center text-teal-700 hover:underline">
                  AI &amp; reminder settings
                </Link>
              </p>
            </div>
          </div>
        </section>

        {/* Due Reminders + Status Breakdown */}
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-5 space-y-6">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Status breakdown</h2>
              <dl className="mt-4 divide-y divide-slate-100 text-sm">
                {LEAD_STATUSES.map((status) => (
                  <div key={status} className="flex items-center justify-between py-2.5">
                    <dt className="text-slate-600">{LEAD_STATUS_LABELS[status]}</dt>
                    <dd className="font-mono font-medium tabular-nums text-slate-900">
                      {stats.statusCounts[status]}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="border-t border-slate-100 pt-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">Pilot metrics</h2>
                <span className="text-xs text-slate-500">Real-time</span>
              </div>
              <dl className="mt-3 divide-y divide-slate-100 text-sm">
                <div className="flex items-center justify-between py-2.5 gap-4">
                  <dt className="text-slate-600">Median first contact</dt>
                  <dd className="font-mono font-medium tabular-nums text-slate-900">
                    {pilotMetrics.medianFirstContactMinutes !== null
                      ? `${pilotMetrics.medianFirstContactMinutes} min`
                      : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5 gap-4">
                  <dt className="text-slate-600">Uncontacted &gt; 24h</dt>
                  <dd className="font-mono font-medium tabular-nums text-slate-900">
                    {pilotMetrics.uncontactedAfter24hCount}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5 gap-4">
                  <dt className="text-slate-600">Opened replies edited</dt>
                  <dd className="font-mono text-xs font-medium tabular-nums text-slate-900">
                    {pilotMetrics.openedRepliesTotal > 0
                      ? `${pilotMetrics.openedRepliesEdited}/${pilotMetrics.openedRepliesTotal} (${editedPercent}%)`
                      : 'No opened drafts yet'}
                  </dd>
                </div>
              </dl>
            </div>
          </section>

          <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-7 space-y-6">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-slate-900">Due reminders</h2>
                <Link
                  href="/leads?status=follow_up_due"
                  className="inline-flex min-h-11 items-center text-xs font-medium text-teal-700 hover:text-teal-800"
                >
                  Filter follow-ups
                </Link>
              </div>

              {reminders.overdue.length === 0 && reminders.upcoming.length === 0 ? (
                <p className="mt-3 rounded-lg border border-dashed border-slate-200 px-4 py-4 text-xs text-slate-500">
                  No follow-up reminders scheduled or due right now. Mark a lead as contacted or set
                  a reminder from any lead detail page.
                </p>
              ) : (
                <div className="mt-3 space-y-4">
                  {reminders.overdue.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-amber-800">
                        Due / overdue ({reminders.overdue.length})
                      </p>
                      <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-amber-200 bg-amber-50/40 px-3">
                        {reminders.overdue.slice(0, 6).map((item) => (
                          <li
                            key={`${item.leadId}-${item.jobId ?? 'due'}`}
                            className="flex items-center justify-between gap-3 py-2 text-sm"
                          >
                            <div className="min-w-0 flex-1">
                              <Link
                                href={`/leads/${item.leadId}`}
                                className="inline-flex min-h-11 items-center font-medium text-slate-900 hover:text-teal-800 wrap-anywhere"
                              >
                                {item.leadName}
                              </Link>
                              <p className="text-xs text-slate-500">
                                {LEAD_STATUS_LABELS[item.leadStatus]}
                              </p>
                            </div>
                            <time
                              dateTime={item.runAfter}
                              className="font-mono text-xs tabular-nums text-amber-900 shrink-0"
                            >
                              {new Date(item.runAfter).toLocaleString('en-PK', {
                                timeZone: workspace.timezone,
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                            </time>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {reminders.upcoming.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-slate-600">
                        Upcoming ({reminders.upcoming.length})
                      </p>
                      <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 px-3">
                        {reminders.upcoming.slice(0, 5).map((item) => (
                          <li
                            key={`${item.leadId}-${item.jobId ?? 'upcoming'}`}
                            className="flex items-center justify-between gap-3 py-1.5 text-sm"
                          >
                            <Link
                              href={`/leads/${item.leadId}`}
                              className="inline-flex min-h-11 items-center font-medium text-slate-900 hover:text-teal-800 min-w-0 wrap-anywhere"
                            >
                              {item.leadName}
                            </Link>
                            <time
                              dateTime={item.runAfter}
                              className="font-mono text-xs tabular-nums text-slate-500 shrink-0"
                            >
                              {new Date(item.runAfter).toLocaleString('en-PK', {
                                timeZone: workspace.timezone,
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                            </time>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="border-t border-slate-100 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-slate-900">Recent activity</h2>
                <Link
                  href="/activity"
                  className="inline-flex min-h-11 items-center text-xs font-medium text-teal-700 hover:text-teal-800"
                >
                  Full activity log
                </Link>
              </div>

              {stats.recentEvents.length === 0 ? (
                <div className="mt-4 rounded-lg border border-dashed border-slate-200 p-6 text-center">
                  <p className="text-sm font-medium text-slate-700">No lead activity yet</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Add a lead manually or share your hosted public form link to get started.
                  </p>
                  <div className="mt-4 flex justify-center gap-3">
                    <Link
                      href="/leads"
                      className="inline-flex min-h-11 items-center rounded-lg bg-teal-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-teal-800"
                    >
                      Open Leads
                    </Link>
                  </div>
                </div>
              ) : (
                <ul className="mt-4 divide-y divide-slate-100 text-sm">
                  {stats.recentEvents.map((ev) => (
                    <li key={ev.id} className="py-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <Link
                          href={`/leads/${ev.leadId}`}
                          className="inline-flex min-h-11 items-center font-medium text-slate-900 hover:text-teal-800 wrap-anywhere"
                        >
                          {ev.leadName}
                        </Link>
                        <time
                          dateTime={ev.createdAt}
                          className="font-mono text-xs tabular-nums text-slate-500 shrink-0"
                        >
                          {new Date(ev.createdAt).toLocaleString('en-PK', {
                            timeZone: workspace.timezone,
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </time>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 wrap-anywhere">
                        {ev.type.replace(/_/g, ' ')}
                        {ev.body ? ` · ${ev.body}` : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>

        {/* Workspace Configuration Summary */}
        <section
          id="workspace"
          className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">Workspace configuration</h2>
            <Link
              href="/settings/workspace"
              className="inline-flex min-h-11 items-center text-xs font-medium text-teal-700 hover:text-teal-800"
            >
              Workspace &amp; usage
            </Link>
          </div>
          <dl className="mt-4 grid gap-4 border-t border-slate-100 pt-4 text-sm md:grid-cols-2 lg:grid-cols-3">
            <div className="min-w-0">
              <dt className="text-xs text-slate-500">Workspace Slug</dt>
              <dd className="mt-1 font-mono text-slate-900 wrap-anywhere">{workspace.slug}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-slate-500">Timezone</dt>
              <dd className="mt-1 text-slate-900">{workspace.timezone}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-slate-500">Business Type</dt>
              <dd className="mt-1 capitalize text-slate-900">
                {workspace.businessType.replace(/_/g, ' ')}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-slate-500">Primary Public Form Key</dt>
              <dd className="mt-1 font-mono text-slate-900 wrap-anywhere">
                {workspace.publicKey ?? 'Provisioned'}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-slate-500">Support Email</dt>
              <dd className="mt-1 text-slate-900 wrap-anywhere">{workspace.supportEmail ?? 'Not set'}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-slate-500">Auto-send Replies</dt>
              <dd className="mt-1 flex min-h-11 items-center gap-2">
                <input
                  id="auto-send-locked"
                  type="checkbox"
                  checked={false}
                  disabled
                  aria-describedby="auto-send-note"
                  className="h-5 w-5 rounded border-slate-300 text-slate-400"
                />
                <label htmlFor="auto-send-locked" className="text-slate-600">
                  Disabled
                </label>
                <span id="auto-send-note" className="text-xs text-slate-500">
                  (Coming later)
                </span>
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </AppShell>
  );
}
