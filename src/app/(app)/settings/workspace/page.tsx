import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app/app-shell';
import { SettingsNav } from '@/components/settings/settings-nav';
import { WorkspaceSettingsForm } from '@/components/workspace/workspace-settings-form';
import { WorkspaceDangerZone } from '@/components/workspace/workspace-danger-zone';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';
import { getWorkspaceUsageAndTeam } from '@/lib/reminders/queries';

export const dynamic = 'force-dynamic';

export default async function WorkspaceSettingsPage() {
  const context = await getCurrentWorkspaceContext();
  if (!context) redirect('/login');
  if (!context.workspace) {
    redirect(context.suspendedWorkspace ? '/suspended' : '/onboarding');
  }

  const details = await getWorkspaceUsageAndTeam(context.workspace.tenantId);

  const leadsPct =
    details.leadsLimit && details.leadsLimit > 0
      ? Math.min(Math.round((details.leadsUsed / details.leadsLimit) * 100), 100)
      : null;
  const aiPct =
    details.aiCallsLimit && details.aiCallsLimit > 0
      ? Math.min(Math.round((details.aiCallsUsed / details.aiCallsLimit) * 100), 100)
      : null;

  return (
    <AppShell workspace={context.workspace} userEmail={context.email}>
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Workspace &amp; usage
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Agency profile, current plan, monthly quota usage, and team members.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={`/app/${encodeURIComponent(context.workspace.slug)}/billing`}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Billing &amp; plan
            </Link>
            <Link
              href="/settings/team"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Manage team
            </Link>
          </div>
        </div>

        <SettingsNav />

        <WorkspaceSettingsForm
          role={context.workspace.role}
          initialName={context.workspace.name}
          slug={context.workspace.slug}
          initialBusinessType={context.workspace.businessType}
          initialWebsite={context.workspace.website}
          initialTimezone={context.workspace.timezone}
          initialSupportEmail={context.workspace.supportEmail}
        />

        {/* Plan & Monthly Usage */}
        <div className="grid gap-6 md:grid-cols-2">
          <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Subscription plan</h2>
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-600">Plan</dt>
                <dd className="wrap-anywhere font-semibold text-slate-900">{details.planName}</dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-600">Plan code</dt>
                <dd className="wrap-anywhere font-mono text-xs text-slate-800">{details.planCode}</dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-600">Status</dt>
                <dd className="capitalize text-slate-900">{details.subscriptionStatus}</dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-600">CSV export</dt>
                <dd className="text-end text-slate-900">
                  {details.csvExportAllowed ? 'Included in plan' : 'Upgrade required'}
                </dd>
              </div>
            </dl>
          </section>

          <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Monthly usage</h2>

            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-slate-700">Leads captured</span>
                  <span className="font-mono font-medium tabular-nums text-slate-900">
                    {details.leadsUsed} /{' '}
                    {details.leadsLimit !== null ? details.leadsLimit : 'Unconfigured'}
                  </span>
                </div>
                {leadsPct !== null && (
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-teal-700"
                      style={{ width: `${leadsPct}%` }}
                    />
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-slate-700">AI qualification calls</span>
                  <span className="font-mono font-medium tabular-nums text-slate-900">
                    {details.aiCallsUsed} /{' '}
                    {details.aiCallsLimit !== null ? details.aiCallsLimit : 'Unconfigured'}
                  </span>
                </div>
                {aiPct !== null && (
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-teal-700"
                      style={{ width: `${aiPct}%` }}
                    />
                  </div>
                )}
              </div>

              {(details.leadsLimit === null || details.aiCallsLimit === null) && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Plan quota configuration is incomplete for this workspace. AI runs fail closed
                  until limits are configured, while lead intake remains available.
                </p>
              )}
            </div>
          </section>
        </div>

        <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">Team members &amp; seats</h2>
            <p className="mt-1 text-sm text-slate-600">
              {details.teamMembers.filter((m) => m.status === 'active' || m.status === 'invited').length}{' '}
              / {details.seatsLimit !== null ? details.seatsLimit : 'Unconfigured'} seats allocated.
              Invite members or manage staff/admin roles on the Team page.
            </p>
          </div>
          <Link
            href="/settings/team"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Open Team settings
          </Link>
        </section>

        <WorkspaceDangerZone
          role={context.workspace.role}
          slug={context.workspace.slug}
          csvExportAllowed={details.csvExportAllowed}
        />
      </div>
    </AppShell>
  );
}
