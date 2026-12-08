'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Save } from 'lucide-react';
import { updatePlanAction } from '@/app/admin/actions';
import { useToast } from '@/components/ui/ToastProvider';
import { formatPlanPrice, type NormalizedPlan } from '@/lib/plans/normalize';
import { updatePlanSchema } from '@/lib/validation/plans';

interface PlanDraftRowProps {
  plan: NormalizedPlan;
}

function PlanEditorCard({ plan }: PlanDraftRowProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState(plan.name);
  const [priceMinor, setPriceMinor] = useState(String(plan.priceMinor));
  const [active, setActive] = useState(plan.active);
  const [leadsPerMonth, setLeadsPerMonth] = useState(
    String(plan.limits.leads_per_month)
  );
  const [aiCallsPerMonth, setAiCallsPerMonth] = useState(
    String(plan.limits.ai_calls_per_month)
  );
  const [emailsPerMonth, setEmailsPerMonth] = useState(
    String(plan.limits.emails_per_month)
  );
  const [staffSeats, setStaffSeats] = useState(String(plan.limits.staff_seats));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const parsedPreviewPrice = Number(priceMinor);
  const formattedPreview = Number.isFinite(parsedPreviewPrice)
    ? formatPlanPrice(Math.max(0, Math.round(parsedPreviewPrice)), plan.currency)
    : '—';

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (isPending) return;
    setErrorMessage(null);

    const parsed = updatePlanSchema.safeParse({
      planId: plan.id,
      name,
      price_minor: Number(priceMinor),
      active,
      limits: {
        leads_per_month: Number(leadsPerMonth),
        ai_calls_per_month: Number(aiCallsPerMonth),
        emails_per_month: Number(emailsPerMonth),
        staff_seats: Number(staffSeats),
      },
    });

    if (!parsed.success) {
      const msg =
        parsed.error.issues[0]?.message ?? 'Please check all plan fields.';
      setErrorMessage(msg);
      return;
    }

    startTransition(async () => {
      const result = await updatePlanAction(parsed.data);
      if (!result.ok) {
        setErrorMessage(result.message);
        showToast(result.message, 'error');
        return;
      }

      showToast(result.message, 'success');
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSave}
      className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{plan.name}</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Code: <span className="font-mono text-slate-700">{plan.code}</span>{' '}
            <span aria-hidden="true">·</span> Currency:{' '}
            <span className="font-mono text-slate-700">{plan.currency}</span>
          </p>
        </div>

        <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            disabled={isPending}
            className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
          />
          <span>Active</span>
        </label>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
        >
          {errorMessage}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor={`plan-name-${plan.id}`}
            className="block text-xs font-medium text-slate-600"
          >
            Display name
          </label>
          <input
            id={`plan-name-${plan.id}`}
            type="text"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={isPending}
            className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
          />
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-2">
            <label
              htmlFor={`plan-price-${plan.id}`}
              className="block text-xs font-medium text-slate-600"
            >
              price_minor ({plan.currency} minor units)
            </label>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {formattedPreview}
            </span>
          </div>
          <input
            id={`plan-price-${plan.id}`}
            type="number"
            min={0}
            required
            value={priceMinor}
            onChange={(e) => setPriceMinor(e.target.value)}
            disabled={isPending}
            className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
          />
        </div>
      </div>

      <div>
        <p className="text-xs font-medium text-slate-600">
          limits JSON keys
        </p>
        <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor={`plan-leads-${plan.id}`}
              className="block font-mono text-xs text-slate-700"
            >
              leads_per_month
            </label>
            <input
              id={`plan-leads-${plan.id}`}
              type="number"
              min={0}
              required
              value={leadsPerMonth}
              onChange={(e) => setLeadsPerMonth(e.target.value)}
              disabled={isPending}
              className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
            />
          </div>

          <div>
            <label
              htmlFor={`plan-ai-${plan.id}`}
              className="block font-mono text-xs text-slate-700"
            >
              ai_calls_per_month
            </label>
            <input
              id={`plan-ai-${plan.id}`}
              type="number"
              min={0}
              required
              value={aiCallsPerMonth}
              onChange={(e) => setAiCallsPerMonth(e.target.value)}
              disabled={isPending}
              className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
            />
          </div>

          <div>
            <label
              htmlFor={`plan-emails-${plan.id}`}
              className="block font-mono text-xs text-slate-700"
            >
              emails_per_month
            </label>
            <input
              id={`plan-emails-${plan.id}`}
              type="number"
              min={0}
              required
              value={emailsPerMonth}
              onChange={(e) => setEmailsPerMonth(e.target.value)}
              disabled={isPending}
              className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
            />
          </div>

          <div>
            <label
              htmlFor={`plan-seats-${plan.id}`}
              className="block font-mono text-xs text-slate-700"
            >
              staff_seats
            </label>
            <input
              id={`plan-seats-${plan.id}`}
              type="number"
              min={1}
              required
              value={staffSeats}
              onChange={(e) => setStaffSeats(e.target.value)}
              disabled={isPending}
              className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
            />
          </div>
        </div>
      </div>

      <div className="flex justify-end border-t border-slate-100 pt-4">
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-60"
        >
          {isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{isPending ? 'Saving…' : 'Save plan'}</span>
        </button>
      </div>
    </form>
  );
}

export function PlansEditor({ plans }: { plans: NormalizedPlan[] }) {
  if (plans.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        No plans exist in the plans table yet.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {plans.map((plan) => (
        <PlanEditorCard key={plan.id} plan={plan} />
      ))}
    </div>
  );
}
