import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app/app-shell';
import { BillingManager } from '@/components/billing/billing-manager';
import { OverLimitBanner } from '@/components/billing/over-limit-banner';
import { TeamInvitePanel } from '@/components/workspace/team-invite-panel';
import { formatLimitNumber, formatPlanPrice } from '@/lib/billing/format';
import { getTenantBillingOverview } from '@/lib/billing/queries';
import { readPlanFeatures } from '@/lib/plans/limits';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';

export const dynamic = 'force-dynamic';

function UsageBar({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number | null;
}) {
  const isOverLimit = limit !== null && used > limit;
  const isAtLimit = limit !== null && used >= limit;
  const pct =
    limit !== null && limit > 0
      ? Math.min(Math.round((used / limit) * 100), 100)
      : limit === 0 && used > 0
        ? 100
        : null;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="font-mono text-xs tabular-nums text-slate-900">
          {formatLimitNumber(used)} / {formatLimitNumber(limit)}
          {isOverLimit ? ' · Over limit' : isAtLimit ? ' · At limit' : ''}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
        {pct !== null && (
          <div
            className={`h-full transition-all ${
              isAtLimit ? 'bg-amber-600' : 'bg-teal-700'
            }`}
            style={{ width: `${pct}%` }}
          />
        )}
      </div>
    </div>
  );
}

export default async function TenantBillingPage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}) {
  const context = await getCurrentWorkspaceContext();
  if (!context) {
    redirect('/login');
  }
  if (!context.workspace) {
    redirect(context.suspendedWorkspace ? '/suspended' : '/onboarding');
  }

  const { tenantSlug } = await params;
  const overview = await getTenantBillingOverview(tenantSlug, context.userId);
  if (!overview) {
    redirect(`/app/${encodeURIComponent(context.workspace.slug)}/billing`);
  }

  const shellWorkspace =
    context.workspace.tenantId === overview.tenantId
      ? context.workspace
      : {
          ...context.workspace,
          tenantId: overview.tenantId,
          name: overview.tenantName,
          slug: overview.tenantSlug,
          timezone: overview.timezone,
          role: overview.callerRole,
          planName: overview.currentPlan.name,
          planCode: overview.currentPlan.code,
          subscriptionStatus: overview.subscriptionStatus,
          currentPeriodEnd: overview.currentPeriodEnd,
        };

  return (
    <AppShell workspace={shellWorkspace} userEmail={context.email}>
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Billing &amp; usage
            </h1>
            <p className="mt-1 text-sm text-slate-600 wrap-anywhere">
              Subscription status, monthly quota consumption, and team seats for{' '}
              {overview.tenantName}.
            </p>
          </div>
          <div className="flex w-full sm:w-auto flex-wrap items-center gap-2.5">
            <Link
              href="/pricing"
              className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Public pricing
            </Link>
            <Link
              href="/settings/workspace"
              className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Workspace settings
            </Link>
          </div>
        </div>

        <OverLimitBanner
          tenantSlug={overview.tenantSlug}
          overQuotaCount={overview.overQuotaLeadsCount}
        />

        {/* Current Plan & Monthly Quotas */}
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Current subscription</h2>
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="flex items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-600">Plan</dt>
                <dd className="font-semibold text-slate-900">
                  {overview.currentPlan.name} ({overview.currentPlan.code})
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-600">Rate</dt>
                <dd className="font-mono tabular-nums text-slate-900">
                  {formatPlanPrice(
                    overview.currentPlan.price,
                    overview.currentPlan.currency,
                    overview.currentPlan.code,
                    overview.currentPlan.billingInterval
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-600">Status</dt>
                <dd className="capitalize font-medium text-slate-900">
                  {overview.subscriptionStatus.replace(/_/g, ' ')}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-600">Billing channel</dt>
                <dd className="capitalize text-slate-700">{overview.subscriptionProvider}</dd>
              </div>
              <div className="flex items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-600">Current period end</dt>
                <dd className="font-mono text-xs tabular-nums text-slate-900">
                  {overview.currentPeriodEnd
                    ? new Date(overview.currentPeriodEnd).toLocaleDateString('en-PK', {
                        timeZone: overview.timezone,
                        dateStyle: 'medium',
                      })
                    : 'No expiry (open tier)'}
                </dd>
              </div>
              {overview.graceUntil && overview.subscriptionStatus === 'past_due' && (
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-amber-800">Grace period until</dt>
                  <dd className="font-mono text-xs tabular-nums font-medium text-amber-900">
                    {new Date(overview.graceUntil).toLocaleDateString('en-PK', {
                      timeZone: overview.timezone,
                      dateStyle: 'medium',
                    })}
                  </dd>
                </div>
              )}
              {overview.cancelAtPeriodEnd && (
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-amber-800">Renewal</dt>
                  <dd className="text-xs font-medium text-amber-900">Cancels at period end</dd>
                </div>
              )}
              {overview.manualReference && (
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-slate-600">Payment reference</dt>
                  <dd className="font-mono text-xs text-slate-900 wrap-anywhere">
                    {overview.manualReference}
                  </dd>
                </div>
              )}
              {readPlanFeatures(overview.currentPlan.featuresJson).map((feature) => (
                <div key={feature.key} className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-slate-600">{feature.label}</dt>
                  <dd
                    className={`text-xs font-medium ${
                      feature.enabled ? 'text-teal-800' : 'text-slate-400'
                    }`}
                  >
                    {feature.enabled ? 'Included' : 'Not included'}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">Monthly usage &amp; seats</h2>
              <span className="text-xs text-slate-500">Current UTC billing month</span>
            </div>

            <div className="space-y-4">
              <UsageBar
                label="Leads captured"
                used={overview.usage.leadsUsed}
                limit={overview.usage.leadsLimit}
              />
              <UsageBar
                label="AI qualification calls"
                used={overview.usage.aiCallsUsed}
                limit={overview.usage.aiCallsLimit}
              />
              <UsageBar
                label="Emails sent"
                used={overview.usage.emailsSent}
                limit={overview.usage.emailsLimit}
              />
              <UsageBar
                label="Team seats (active + invited)"
                used={overview.usage.seatsUsed}
                limit={overview.usage.seatsLimit}
              />
            </div>
          </section>
        </div>

        <BillingManager
          tenantSlug={overview.tenantSlug}
          timezone={overview.timezone}
          callerRole={overview.callerRole}
          isPlatformAdmin={overview.isPlatformAdmin}
          configuredProvider={overview.configuredProvider}
          currentPlanCode={overview.currentPlan.code}
          plans={overview.plans}
          recentRequests={overview.recentRequests}
          initialInstructions={overview.manualInstructions}
        />

        <TeamInvitePanel
          tenantSlug={overview.tenantSlug}
          timezone={overview.timezone}
          callerRole={overview.callerRole}
          seatsLimit={overview.usage.seatsLimit}
          members={overview.teamMembers}
        />
      </div>
    </AppShell>
  );
}
