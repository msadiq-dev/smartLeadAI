'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { ArrowUpRight, Banknote, CheckCircle2, Loader2, Send } from 'lucide-react';
import { requestPlanUpgradeAction } from '@/app/app/usage/actions';
import { useToast } from '@/components/ui/ToastProvider';
import { getUsageBarTone } from '@/lib/dashboard/stats';
import { formatInTenantTimezone } from '@/lib/leads/constants';
import { formatPlanPrice, type NormalizedPlan } from '@/lib/plans/normalize';

export interface UsageMeterItem {
  key: string;
  label: string;
  used: number;
  limit: number;
}

interface UsagePlanPanelProps {
  currentPlan: NormalizedPlan | null;
  subscriptionStatus: string;
  periodEnd: string | null;
  timezone: string;
  monthLabel: string;
  usageMeters: UsageMeterItem[];
  availablePlans: NormalizedPlan[];
  lastUpgradeRequestAt: string | null;
}

function getStatusLabel(status: string): string {
  switch (status) {
    case 'active':
      return 'Active';
    case 'trialing':
      return 'Trial';
    case 'past_due':
      return 'Past due';
    case 'canceled':
    case 'cancelled':
      return 'Canceled';
    default:
      return status.replace(/_/g, ' ');
  }
}

export function UsagePlanPanel({
  currentPlan,
  subscriptionStatus,
  periodEnd,
  timezone,
  monthLabel,
  usageMeters,
  availablePlans,
  lastUpgradeRequestAt,
}: UsagePlanPanelProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();

  const upgradeCandidates = availablePlans.filter(
    (plan) => !currentPlan || plan.id !== currentPlan.id
  );
  const [selectedPlanCode, setSelectedPlanCode] = useState<string>(
    upgradeCandidates[0]?.code ?? currentPlan?.code ?? ''
  );
  const [note, setNote] = useState('');
  const [sentBanner, setSentBanner] = useState<string | null>(null);

  function handleRequestUpgrade(e: React.FormEvent) {
    e.preventDefault();
    if (isPending) return;
    setSentBanner(null);

    startTransition(async () => {
      const result = await requestPlanUpgradeAction({
        requestedPlanCode: selectedPlanCode,
        note,
      });

      if (!result.ok) {
        showToast(result.message, 'error');
        return;
      }

      setSentBanner(result.message);
      setNote('');
      showToast(result.message, 'success');
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* Current Plan & Monthly Usage */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div>
            <p className="text-xs font-medium text-slate-500">Current plan</p>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <h2 className="text-xl font-semibold text-slate-900">
                {currentPlan?.name ?? 'Starter'}
              </h2>
              {currentPlan && (
                <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {formatPlanPrice(currentPlan.priceMinor, currentPlan.currency)}
                  {currentPlan.priceMinor > 0 ? '/mo' : ''}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Status: <span className="font-medium text-slate-800">{getStatusLabel(subscriptionStatus)}</span>
              {currentPlan?.code ? (
                <>
                  {' '}
                  <span aria-hidden="true">·</span> Code:{' '}
                  <span className="font-mono text-slate-700">{currentPlan.code}</span>
                </>
              ) : null}
            </p>
          </div>

          <dl className="divide-y divide-slate-100 border-t border-slate-100 text-sm">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">Period ends</dt>
              <dd className="font-medium text-slate-900 tabular-nums">
                {periodEnd ? formatInTenantTimezone(periodEnd, timezone) : 'Not set'}
              </dd>
            </div>
            {currentPlan && (
              <>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600">Monthly leads limit</dt>
                  <dd className="font-mono text-slate-900 tabular-nums">
                    {currentPlan.limits.leads_per_month.toLocaleString()}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600">Monthly AI calls limit</dt>
                  <dd className="font-mono text-slate-900 tabular-nums">
                    {currentPlan.limits.ai_calls_per_month.toLocaleString()}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600">Monthly emails limit</dt>
                  <dd className="font-mono text-slate-900 tabular-nums">
                    {currentPlan.limits.emails_per_month.toLocaleString()}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600">Team seats</dt>
                  <dd className="font-mono text-slate-900 tabular-nums">
                    {currentPlan.limits.staff_seats.toLocaleString()}
                  </dd>
                </div>
              </>
            )}
          </dl>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Usage for {monthLabel}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Meters turn orange at 80% and red when the monthly limit is reached.
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-5">
            {usageMeters.map((meter) => {
              const info = getUsageBarTone(meter.used, meter.limit);
              const barColorClass =
                info.tone === 'exceeded'
                  ? 'bg-red-600'
                  : info.tone === 'warning'
                    ? 'bg-orange-500'
                    : 'bg-emerald-700';

              return (
                <div key={meter.key}>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-medium text-slate-800">{meter.label}</span>
                    <div className="flex items-center gap-2.5 tabular-nums">
                      {info.statusText && (
                        <span
                          className={clsx(
                            'text-xs font-medium',
                            info.tone === 'exceeded'
                              ? 'text-red-700'
                              : 'text-orange-700'
                          )}
                        >
                          {info.statusText}
                        </span>
                      )}
                      <span className="font-mono text-sm text-slate-900">
                        {meter.used.toLocaleString()} /{' '}
                        {meter.limit.toLocaleString()}
                      </span>
                      <span className="w-12 text-right font-mono text-xs text-slate-500">
                        ({info.percent}%)
                      </span>
                    </div>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={meter.label}
                    aria-valuemin={0}
                    aria-valuemax={meter.limit}
                    aria-valuenow={meter.used}
                    className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
                  >
                    <div
                      className={clsx(
                        'h-full rounded-full transition-all duration-200',
                        barColorClass
                      )}
                      style={{ width: `${info.clampedPercent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Request Upgrade & Pilot Transfer Notice */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
              <Banknote className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Request plan upgrade
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                During the pilot, plan payments are handled via bank transfer or
                mobile-wallet transfer (JazzCash / Easypaisa). Submit a request
                below and the platform owner will email transfer instructions and
                activate your plan.
              </p>
            </div>
          </div>

          {sentBanner && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
              <span>{sentBanner}</span>
            </div>
          )}

          {lastUpgradeRequestAt && !sentBanner && (
            <p className="text-xs text-slate-500">
              Last upgrade request sent on{' '}
              <span className="tabular-nums font-medium text-slate-700">
                {formatInTenantTimezone(lastUpgradeRequestAt, timezone)}
              </span>
              .
            </p>
          )}

          <form onSubmit={handleRequestUpgrade} className="space-y-4">
            {availablePlans.length > 0 && (
              <div>
                <label
                  htmlFor="upgrade-plan-select"
                  className="block text-sm font-medium text-slate-800"
                >
                  Desired plan
                </label>
                <select
                  id="upgrade-plan-select"
                  value={selectedPlanCode}
                  onChange={(e) => setSelectedPlanCode(e.target.value)}
                  disabled={isPending}
                  className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
                >
                  {availablePlans.map((plan) => (
                    <option key={plan.id} value={plan.code}>
                      {plan.name} —{' '}
                      {formatPlanPrice(plan.priceMinor, plan.currency)}
                      {plan.priceMinor > 0 ? '/month' : ''} (
                      {plan.limits.leads_per_month.toLocaleString()} leads,{' '}
                      {plan.limits.ai_calls_per_month.toLocaleString()} AI calls)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="upgrade-note"
                className="block text-sm font-medium text-slate-800"
              >
                Notes or preferred contact (optional)
              </label>
              <textarea
                id="upgrade-note"
                rows={3}
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={isPending}
                placeholder="Share your preferred bank/mobile wallet or WhatsApp number for faster activation..."
                className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
              />
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:opacity-60"
            >
              {isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isPending ? 'Sending request…' : 'Request upgrade'}</span>
            </button>
          </form>
        </div>

        {/* Live Plans Comparison Table */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Available plans
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Live monthly quotas and pricing configured on the platform.
            </p>
          </div>

          {availablePlans.length === 0 ? (
            <p className="text-sm text-slate-500">
              No active plans are configured yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="px-3.5 py-2.5">Plan</th>
                    <th className="px-3.5 py-2.5 text-right">Price</th>
                    <th className="px-3.5 py-2.5 text-right">Leads</th>
                    <th className="px-3.5 py-2.5 text-right">AI calls</th>
                    <th className="px-3.5 py-2.5 text-right">Emails</th>
                    <th className="px-3.5 py-2.5 text-right">Seats</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {availablePlans.map((plan) => {
                    const isCurrent = currentPlan?.id === plan.id;
                    return (
                      <tr
                        key={plan.id}
                        className={isCurrent ? 'bg-emerald-50/50' : undefined}
                      >
                        <td className="px-3.5 py-3">
                          <div className="font-medium text-slate-900">
                            {plan.name}
                            {isCurrent ? (
                              <span className="ml-1.5 text-xs font-medium text-emerald-700">
                                (Current)
                              </span>
                            ) : null}
                          </div>
                          <div className="font-mono text-xs text-slate-500">
                            {plan.code}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                          {formatPlanPrice(plan.priceMinor, plan.currency)}
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono text-slate-700 tabular-nums">
                          {plan.limits.leads_per_month.toLocaleString()}
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono text-slate-700 tabular-nums">
                          {plan.limits.ai_calls_per_month.toLocaleString()}
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono text-slate-700 tabular-nums">
                          {plan.limits.emails_per_month.toLocaleString()}
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono text-slate-700 tabular-nums">
                          {plan.limits.staff_seats.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {upgradeCandidates.length > 0 && (
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>
                Need custom monthly limits? Mention your expected lead volume in
                the note.
              </span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
