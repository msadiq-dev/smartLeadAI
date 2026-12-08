'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { activateTenantPlanAction } from '@/app/admin/actions';
import { useToast } from '@/components/ui/ToastProvider';
import { formatInTenantTimezone } from '@/lib/leads/constants';
import { formatPlanPrice, type NormalizedPlan } from '@/lib/plans/normalize';

interface ActivatePlanFormProps {
  tenantId: string;
  tenantTimezone: string;
  currentPlanCode: string | null;
  plans: NormalizedPlan[];
}

export function ActivatePlanForm({
  tenantId,
  tenantTimezone,
  currentPlanCode,
  plans,
}: ActivatePlanFormProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();

  const defaultPlanCode =
    plans.find((p) => p.code !== currentPlanCode)?.code ??
    plans[0]?.code ??
    '';

  const [planCode, setPlanCode] = useState(defaultPlanCode);
  const [days, setDays] = useState('30');
  const [lastAudit, setLastAudit] = useState<{
    id: string;
    action: string;
    details: unknown;
    created_at: string;
  } | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isPending || !planCode) return;

    startTransition(async () => {
      const result = await activateTenantPlanAction({
        tenantId,
        planCode,
        days: Number(days),
      });

      if (!result.ok) {
        showToast(result.message, 'error');
        return;
      }

      setLastAudit(result.auditEntry ?? null);
      showToast(result.message, 'success');
      router.refresh();
    });
  }

  const selectedPlan = plans.find((p) => p.code === planCode) ?? null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Activate plan
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Updates the workspace&apos;s active subscription and limits
            immediately via <code>activate_plan</code> and writes an audit entry.
          </p>
        </div>
      </div>

      {plans.length === 0 ? (
        <p className="text-sm text-slate-500">
          No plans found in the plans table.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="activate-plan-code"
                className="block text-sm font-medium text-slate-800"
              >
                Plan
              </label>
              <select
                id="activate-plan-code"
                value={planCode}
                onChange={(e) => setPlanCode(e.target.value)}
                disabled={isPending}
                className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
              >
                {plans.map((plan) => (
                  <option key={plan.id} value={plan.code}>
                    {plan.name} ({plan.code}) —{' '}
                    {formatPlanPrice(plan.priceMinor, plan.currency)}
                    {!plan.active ? ' [inactive]' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="activate-plan-days"
                className="block text-sm font-medium text-slate-800"
              >
                Duration (days)
              </label>
              <input
                id="activate-plan-days"
                type="number"
                min={1}
                max={3650}
                required
                value={days}
                onChange={(e) => setDays(e.target.value)}
                disabled={isPending}
                className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
              />
            </div>
          </div>

          {selectedPlan && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 tabular-nums">
              Selected limits:{' '}
              <span className="font-mono font-medium text-slate-900">
                {selectedPlan.limits.leads_per_month.toLocaleString()}
              </span>{' '}
              leads <span aria-hidden="true">·</span>{' '}
              <span className="font-mono font-medium text-slate-900">
                {selectedPlan.limits.ai_calls_per_month.toLocaleString()}
              </span>{' '}
              AI calls <span aria-hidden="true">·</span>{' '}
              <span className="font-mono font-medium text-slate-900">
                {selectedPlan.limits.emails_per_month.toLocaleString()}
              </span>{' '}
              emails <span aria-hidden="true">·</span>{' '}
              <span className="font-mono font-medium text-slate-900">
                {selectedPlan.limits.staff_seats.toLocaleString()}
              </span>{' '}
              seats
            </div>
          )}

          <button
            type="submit"
            disabled={isPending || !planCode}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-60"
          >
            {isPending && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            <span>{isPending ? 'Activating…' : 'Activate plan'}</span>
          </button>
        </form>
      )}

      {lastAudit && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950 space-y-1.5"
        >
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <span>
              Audit entry recorded: {lastAudit.action} (
              {formatInTenantTimezone(lastAudit.created_at, tenantTimezone)})
            </span>
          </div>
          {lastAudit.details ? (
            <pre className="overflow-x-auto rounded bg-white/80 p-2 font-mono text-[11px] text-slate-800">
              {JSON.stringify(lastAudit.details, null, 2)}
            </pre>
          ) : null}
        </div>
      )}
    </div>
  );
}
